/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import co from 'co';
import isGeneratorFn from 'is-generator-fn';
import slash from 'slash';
import StackUtils from 'stack-utils';
import type {Status, TestCaseResult} from '@jest/test-result';
import type {Circus, Global} from '@jest/types';
import {flattenErrorStack} from 'jest-message-util';
import {
  ErrorWithStack,
  convertDescriptorToString,
  formatTime,
  invariant,
  isError,
  isPromise,
} from 'jest-util';
import {format as prettyFormat} from 'pretty-format';
import {UnhandledPromiseRejection} from './UnhandledPromiseRejection';
import {ROOT_DESCRIBE_BLOCK_NAME, getState} from './state';
import {getTestExecutionContext} from './testExecutionContext';

const stackUtils = new StackUtils({cwd: 'A path that does not exist'});

const jestEachBuildDir = slash(path.dirname(require.resolve('jest-each')));

function takesDoneCallback(fn: Circus.AsyncFn): fn is Global.DoneTakingTestFn {
  return fn.length > 0;
}

function isGeneratorFunction(
  fn: Global.PromiseReturningTestFn | Global.GeneratorReturningTestFn,
): fn is Global.GeneratorReturningTestFn {
  return isGeneratorFn(fn);
}

export const makeDescribe = (
  name: Circus.BlockName,
  parent?: Circus.DescribeBlock,
  mode?: Circus.BlockMode,
): Circus.DescribeBlock => {
  let _mode = mode;
  if (parent && !mode) {
    // If not set explicitly, inherit from the parent describe.
    _mode = parent.mode;
  }

  return {
    type: 'describeBlock', // eslint-disable-next-line sort-keys
    children: [],
    failedSetups: 0,
    hooks: [],
    mode: _mode,
    name: convertDescriptorToString(name),
    parent,
    setupPassed: false,
  };
};

export const makeTest = (
  fn: Circus.TestFn,
  mode: Circus.TestMode,
  concurrent: boolean,
  name: Circus.TestName,
  parent: Circus.DescribeBlock,
  timeout: number | undefined,
  asyncError: Circus.Exception,
  failing: boolean,
): Circus.TestEntry => ({
  type: 'test', // eslint-disable-next-line sort-keys
  asyncError,
  concurrent,
  duration: null,
  errors: [],
  failedAttempts: 0,
  failing,
  fn,
  invocations: 0,
  mode,
  name: convertDescriptorToString(name),
  numPassingAsserts: 0,
  parent,
  retryReasons: [],
  startedAt: null,
  status: null,
  timeout,
  unhandledRejectionErrorByPromise: new Map(),
});

export const isTestSkipped = (
  test: Circus.TestEntry,
  {hasFocusedTests, testNamePattern}: Circus.State,
  parentSkipped = test.parent.mode === 'skip',
): boolean =>
  parentSkipped ||
  test.mode === 'skip' ||
  (hasFocusedTests && test.mode === undefined) ||
  (testNamePattern != null && !testNamePattern.test(getTestID(test)));

const isTestEnabled = (test: Circus.TestEntry, state = getState()): boolean =>
  test.mode !== 'todo' && !isTestSkipped(test, state);

const hasEnabledTest = (describeBlock: Circus.DescribeBlock): boolean =>
  describeBlock.children.some(child =>
    child.type === 'describeBlock'
      ? hasEnabledTest(child)
      : isTestEnabled(child),
  );

type DescribeHooks = {
  beforeAll: Array<Circus.Hook>;
  afterAll: Array<Circus.Hook>;
};

export const getAllHooksForDescribe = (
  describe: Circus.DescribeBlock,
): DescribeHooks => {
  const result: DescribeHooks = {
    afterAll: [],
    beforeAll: [],
  };

  if (hasEnabledTest(describe)) {
    for (const hook of describe.hooks) {
      switch (hook.type) {
        case 'beforeAll':
          result.beforeAll.push(hook);
          break;
        case 'afterAll':
          result.afterAll.push(hook);
          break;
      }
    }
  }

  return result;
};

type TestHooks = {
  beforeEach: Array<Circus.Hook>;
  afterEach: Array<Circus.Hook>;
};

export const getEachHooksForTest = (test: Circus.TestEntry): TestHooks => {
  const result: TestHooks = {afterEach: [], beforeEach: []};
  let block: Circus.DescribeBlock | undefined | null = test.parent;

  do {
    const beforeEachForCurrentBlock = [];
    for (const hook of block.hooks) {
      switch (hook.type) {
        case 'beforeEach':
          beforeEachForCurrentBlock.push(hook);
          break;
        case 'afterEach':
          result.afterEach.push(hook);
          break;
      }
    }
    // 'beforeEach' hooks are executed from top to bottom, the opposite of the
    // way we traversed it.
    result.beforeEach.unshift(...beforeEachForCurrentBlock);
  } while ((block = block.parent));
  return result;
};

export const describeBlockHasTests = (
  describe: Circus.DescribeBlock,
): boolean =>
  describe.children.some(
    child => child.type === 'test' || describeBlockHasTests(child),
  );

// The timers of `@sinonjs/fake-timers` have a reference to their clock.
const _isClockStopped = () => {
  try {
    const setTimeout = globalThis.setTimeout as
      {clock?: {tickMode?: {mode: string}}} | undefined;

    return setTimeout?.clock?.tickMode?.mode === 'manual';
  } catch {
    // The test can replace `setTimeout`. An error here would hide the timeout.
    return false;
  }
};

const _makeTimeoutMessage = (
  timeout: number,
  isHook: boolean,
  takesDoneCallback: boolean,
) =>
  `Exceeded timeout of ${formatTime(timeout)} for a ${
    isHook ? 'hook' : 'test'
  }${takesDoneCallback ? ' while waiting for `done()` to be called' : ''}.${
    _isClockStopped()
      ? '\nFake timers are on, so code that waits for a timer does not continue until the test advances the clock, for example with `await jest.advanceTimersByTimeAsync(1000)`. See https://jestjs.io/docs/timer-mocks.'
      : ''
  }\nAdd a timeout value to this test to increase the timeout, if this is a long-running test. See https://jestjs.io/docs/api#testname-fn-timeout.`;

// Global values can be overwritten by mocks or tests. We'll capture
// the original values in the variables before we require any files.
const {setTimeout, clearTimeout} = globalThis;

function checkIsError(error: unknown): error is Error {
  return !!(error && (error as Error).message && (error as Error).stack);
}

export const callAsyncCircusFn = (
  testOrHook: Circus.TestEntry | Circus.Hook,
  testContext: Circus.TestContext,
  {isHook}: {isHook: boolean},
): Promise<unknown> => {
  let timeoutID: NodeJS.Timeout;
  let completed = false;
  // Not on `testOrHook`: concurrent tests can run the same hook at once.
  let seenDone = false;

  const {fn, asyncError} = testOrHook;
  invariant(fn, 'Tests and hooks should have a function when they are called');
  const doneCallback = takesDoneCallback(fn);
  const context = getTestExecutionContext();
  const getTimeout = () =>
    testOrHook.timeout || context?.testTimeout || getState().testTimeout;

  return new Promise<void>((resolve, reject) => {
    const startedAt = Date.now();
    const startTimer = () => {
      const timeout = getTimeout();
      timeoutID = setTimeout(
        () => reject(_makeTimeoutMessage(timeout, isHook, doneCallback)),
        Math.max(timeout - (Date.now() - startedAt), 0),
      );
    };
    if (context) {
      context.onTimeoutChange = () => {
        clearTimeout(timeoutID);
        startTimer();
      };
    }
    startTimer();

    // If this fn accepts `done` callback we return a promise that fulfills as
    // soon as `done` called.
    if (doneCallback) {
      let returnedValue: unknown = undefined;

      const done = (reason?: Error | string): void => {
        // We need to keep a stack here before the promise tick
        const errorAtDone = new ErrorWithStack(undefined, done);

        if (!completed && seenDone) {
          errorAtDone.message =
            'Expected done to be called once, but it was called multiple times.';

          if (reason) {
            errorAtDone.message += ` Reason: ${prettyFormat(reason, {
              maxDepth: 3,
            })}`;
          }
          reject(errorAtDone);
          throw errorAtDone;
        }
        if (!completed) {
          seenDone = true;
        }

        // Use `Promise.resolve` to allow the event loop to go a single tick in case `done` is called synchronously
        Promise.resolve().then(() => {
          if (returnedValue !== undefined) {
            asyncError.message =
              "Test functions cannot both take a 'done' callback and return something. Either use a 'done' callback, or return a promise.\n" +
              `Returned value: ${prettyFormat(returnedValue, {maxDepth: 3})}`;
            return reject(asyncError);
          }

          let errorAsErrorObject: Error;
          if (checkIsError(reason)) {
            errorAsErrorObject = reason;
          } else {
            errorAsErrorObject = errorAtDone;
            errorAtDone.message = `Failed: ${prettyFormat(reason, {
              maxDepth: 3,
            })}`;
          }

          // Consider always throwing, regardless if `reason` is set or not
          if (completed && reason) {
            errorAsErrorObject.message = `Caught error after test environment was torn down\n\n${errorAsErrorObject.message}`;

            throw errorAsErrorObject;
          }

          return reason ? reject(errorAsErrorObject) : resolve();
        });
      };

      returnedValue = fn.call(testContext, done);

      return;
    }

    let returnedValue: Global.TestReturnValue;
    if (isGeneratorFunction(fn)) {
      returnedValue = co.wrap(fn).call(testContext);
    } else {
      try {
        returnedValue = fn.call(testContext);
      } catch (error) {
        reject(error);
        return;
      }
    }

    if (isPromise(returnedValue)) {
      returnedValue.then(() => resolve(), reject);
      return;
    }

    if (!isHook && returnedValue !== undefined) {
      reject(
        new Error(
          'test functions can only return Promise or undefined.\n' +
            `Returned value: ${prettyFormat(returnedValue, {maxDepth: 3})}`,
        ),
      );
      return;
    }

    // Otherwise this test is synchronous, and if it didn't throw it means
    // it passed.
    resolve();
  }).finally(() => {
    completed = true;
    if (context) {
      context.onTimeoutChange = undefined;
    }
    // If timeout is not cleared/unrefed the node process won't exit until
    // it's resolved.
    timeoutID.unref?.();
    clearTimeout(timeoutID);
  });
};

export const getTestDuration = (test: Circus.TestEntry): number | null => {
  const {startedAt} = test;
  return typeof startedAt === 'number' ? Date.now() - startedAt : null;
};

export const makeUnhandledErrorsResult = (
  unhandledErrors: Circus.State['unhandledErrors'],
): Pick<Circus.RunResult, 'unhandledErrors' | 'unhandledErrorsDetailed'> => {
  const unhandledErrorsDetailed = unhandledErrors.map(_getError);

  return {
    unhandledErrors: unhandledErrorsDetailed.map(flattenErrorStack),
    unhandledErrorsDetailed,
  };
};

export const makeRunResult = (
  describeBlock: Circus.DescribeBlock,
  unhandledErrors: Circus.State['unhandledErrors'],
): Circus.RunResult => ({
  retriedSetups: makeRetriedSetups(describeBlock),
  testResults: makeTestResults(describeBlock),
  ...makeUnhandledErrorsResult(unhandledErrors),
});

const makeRetriedSetups = (
  describeBlock: Circus.DescribeBlock,
): Circus.RunResult['retriedSetups'] => {
  const retriedSetups = describeBlock.children.flatMap(child =>
    child.type === 'describeBlock' ? makeRetriedSetups(child) : [],
  );
  if (describeBlock.failedSetups > 0) {
    retriedSetups.unshift({
      failedAttempts: describeBlock.failedSetups,
      status: describeBlock.setupPassed ? 'passed' : 'failed',
      titles: getTestNamesPath(describeBlock).filter(
        name => name !== ROOT_DESCRIBE_BLOCK_NAME,
      ),
    });
  }
  return retriedSetups;
};

const getTestNamesPath = (
  test: Circus.TestEntry | Circus.DescribeBlock,
): Circus.TestNamesPath => {
  const titles = [];
  let parent: Circus.TestEntry | Circus.DescribeBlock | undefined = test;
  do {
    titles.push(parent.name);
  } while ((parent = parent.parent));

  return titles.reverse();
};

export const makeSingleTestResult = (
  test: Circus.TestEntry,
): Circus.TestResult => {
  const {includeTestLocationInResult} = getState();

  const {status} = test;
  invariant(status, 'Status should be present after tests are run.');

  const testPath = getTestNamesPath(test);

  let location = null;
  if (includeTestLocationInResult) {
    const stackLines = test.asyncError.stack.split('\n');
    const stackLine = stackLines[1];
    let parsedLine = stackUtils.parseLine(stackLine);
    if (parsedLine?.file?.startsWith(jestEachBuildDir)) {
      const stackLine = stackLines[2];
      parsedLine = stackUtils.parseLine(stackLine);
    }
    if (
      parsedLine &&
      typeof parsedLine.column === 'number' &&
      typeof parsedLine.line === 'number'
    ) {
      location = {
        column: parsedLine.column,
        line: parsedLine.line,
      };
    }
  }

  const errorsDetailed = test.errors.map(_getError);
  const retryReasonsDetailed = test.retryReasons.map(_getError);

  return {
    duration: test.duration,
    errors: errorsDetailed.map(flattenErrorStack),
    errorsDetailed,
    failedAttempts: test.failedAttempts,
    failing: test.failing,
    invocations: test.invocations,
    location,
    numPassingAsserts: test.numPassingAsserts,
    retryReasons: retryReasonsDetailed.map(flattenErrorStack),
    retryReasonsDetailed,
    startedAt: test.startedAt,
    status,
    testPath: [...testPath],
  };
};

const makeTestResults = (
  describeBlock: Circus.DescribeBlock,
): Circus.TestResults => {
  const testResults = [];
  const stack: [[Circus.DescribeBlock, number]] = [[describeBlock, 0]];

  while (stack.length > 0) {
    const [currentBlock, childIndex] = stack.pop()!;

    for (let i = childIndex; i < currentBlock.children.length; i++) {
      const child = currentBlock.children[i];

      if (child.type === 'describeBlock') {
        stack.push([currentBlock, i + 1], [child, 0]);
        break;
      }
      if (child.type === 'test') {
        testResults.push(makeSingleTestResult(child));
      }
    }
  }

  return testResults;
};

// Return a string that identifies the test (concat of parent describe block
// names + test title)
const testIds = new WeakMap<Circus.TestEntry, string>();

export const getTestID = (test: Circus.TestEntry): string => {
  const cachedTestId = testIds.get(test);
  if (cachedTestId !== undefined) {
    return cachedTestId;
  }

  const testNamesPath = getTestNamesPath(test);
  testNamesPath.shift(); // remove TOP_DESCRIBE_BLOCK_NAME
  const testId = testNamesPath.join(' ');
  testIds.set(test, testId);
  return testId;
};

const _getError = (
  errors?: Circus.Exception | [Circus.Exception | undefined, Circus.Exception],
): Error => {
  let error;
  let asyncError;

  if (Array.isArray(errors)) {
    error = errors[0];
    asyncError = errors[1];
  } else {
    error = errors;
    // eslint-disable-next-line unicorn/error-message
    asyncError = new Error();
  }

  if (error instanceof UnhandledPromiseRejection) {
    const cause = _getError([error.cause, asyncError]);
    // Failure output only renders a `cause` that is an error or a string.
    return new UnhandledPromiseRejection(
      isError(cause) ? cause : flattenErrorStack(cause),
    );
  }

  if (error && (typeof error.stack === 'string' || error.message)) {
    return error;
  }

  if (asyncError) {
    const message = `thrown: ${prettyFormat(error, {maxDepth: 3})}`;
    return new Error(message, {cause: asyncError});
  }

  return new Error(`thrown: ${prettyFormat(error, {maxDepth: 3})}`);
};

export const isNestedDescribe = (
  describeBlock: Circus.DescribeBlock,
): boolean => describeBlock.parent?.parent !== undefined;

// Circus instances share event handlers, but each has its own getState().
// Handlers need the dispatcher's state to apply the right test filters.
export const addErrorToEachTestUnderDescribe = (
  describeBlock: Circus.DescribeBlock,
  error: Circus.Exception,
  asyncError?: Circus.Exception,
  state = getState(),
): void => {
  for (const child of describeBlock.children) {
    switch (child.type) {
      case 'describeBlock':
        addErrorToEachTestUnderDescribe(child, error, asyncError, state);
        break;
      case 'test':
        if (isTestEnabled(child, state)) {
          child.errors.push(asyncError ? [error, asyncError] : error);
        }
        break;
    }
  }
};

type TestDescription = {
  ancestorTitles: Array<string>;
  fullName: string;
  title: string;
};

const resolveTestCaseStartInfo = (
  testNamesPath: Circus.TestNamesPath,
): TestDescription => {
  const ancestorTitles = testNamesPath.filter(
    name => name !== ROOT_DESCRIBE_BLOCK_NAME,
  );
  const fullName = ancestorTitles.join(' ');
  const title = testNamesPath.at(-1)!;
  // remove title
  ancestorTitles.pop();
  return {
    ancestorTitles,
    fullName,
    title,
  };
};

export const parseSingleTestResult = (
  testResult: Circus.TestResult,
  formatRetryError?: (error: Error) => string,
): TestCaseResult => {
  let status: Status;
  if (testResult.status === 'skip') {
    status = 'pending';
  } else if (testResult.status === 'todo') {
    status = 'todo';
  } else if (testResult.errors.length > 0) {
    status = 'failed';
  } else {
    status = 'passed';
  }

  const {ancestorTitles, fullName, title} = resolveTestCaseStartInfo(
    testResult.testPath,
  );

  return {
    ancestorTitles,
    duration: testResult.duration,
    failedAttempts: testResult.failedAttempts,
    failing: testResult.failing,
    failureDetails: testResult.errorsDetailed,
    failureMessages: [...testResult.errors],
    fullName,
    invocations: testResult.invocations,
    location: testResult.location,
    numPassingAsserts: testResult.numPassingAsserts,
    retryMessages: formatRetryError
      ? testResult.retryReasonsDetailed.map(formatRetryError)
      : undefined,
    retryReasons: [...testResult.retryReasons],
    startedAt: testResult.startedAt,
    status,
    title,
  };
};

export const createTestCaseStartInfo = (
  test: Circus.TestEntry,
): Circus.TestCaseStartInfo => {
  const testPath = getTestNamesPath(test);
  const {ancestorTitles, fullName, title} = resolveTestCaseStartInfo(testPath);

  return {
    ancestorTitles,
    fullName,
    mode: test.mode,
    startedAt: test.startedAt,
    title,
  };
};
