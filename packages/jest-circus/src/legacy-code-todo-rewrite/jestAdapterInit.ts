/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type * as Process from 'node:process';
import type {JestEnvironment} from '@jest/environment';
import {type JestExpect, jestExpect} from '@jest/expect';
import {
  type AssertionResult,
  type Status,
  type TestFileEvent,
  type TestResult,
  createEmptyTestResult,
  makeCollectedTestResult,
} from '@jest/test-result';
import type {Circus, Config, Global} from '@jest/types';
import {
  formatErrorStack,
  formatExecError,
  formatResultsErrors,
} from 'jest-message-util';
import type Runtime from 'jest-runtime';
import {
  SnapshotState,
  addSerializer,
  buildSnapshotResolver,
} from 'jest-snapshot';
import globals from '..';
import {type StackFormatter, setStackFormatter} from '../definitionStacks';
import run from '../run';
import {addEventHandler, dispatch, getState as getRunnerState} from '../state';
import testCaseReportHandler from '../testCaseReportHandler';
import {getTestExecutionContext} from '../testExecutionContext';
import {RETRY_TIMES_SETTER, TEST_TIMEOUT_SETTER} from '../types';
import {unhandledRejectionHandler} from '../unhandledRejectionHandler';
import {
  getTestID,
  isTestSkipped,
  makeUnhandledErrorsResult,
  parseSingleTestResult,
} from '../utils';

interface RuntimeGlobals extends Global.TestFrameworkGlobals {
  expect: JestExpect;
}

// Retry errors are rendered here rather than by the reporter, because
// `retryReasons` only holds strings, without the `errors` of an `AggregateError`.
const makeRetryErrorFormatter =
  (
    config: Config.ProjectConfig,
    globalConfig: Config.GlobalConfig,
    testPath: string,
  ) =>
  (error: Error): string =>
    formatErrorStack(error, config, globalConfig, testPath);

export const isInConcurrentTest = (): boolean =>
  getTestExecutionContext()?.test?.concurrent === true;

let isSetUp = false;

export const teardown = async (): Promise<void> => {
  if (!isSetUp) {
    return;
  }
  isSetUp = false;
  await dispatch({name: 'teardown'});
};

export const initialize = async ({
  config,
  environment,
  formatStack,
  runtime,
  globalConfig,
  localRequire,
  parentProcess,
  sendMessageToJest,
  setGlobalsForRuntime,
  testPath,
}: {
  config: Config.ProjectConfig;
  environment: JestEnvironment;
  formatStack?: StackFormatter;
  runtime: Runtime;
  globalConfig: Config.GlobalConfig;
  localRequire: <T = unknown>(path: string) => T;
  testPath: string;
  parentProcess: typeof Process;
  sendMessageToJest?: TestFileEvent;
  setGlobalsForRuntime: (globals: RuntimeGlobals) => void;
}): Promise<{
  globals: Global.TestFrameworkGlobals;
  snapshotState: SnapshotState;
}> => {
  setStackFormatter(formatStack);

  const testTimeout = config.testTimeout ?? globalConfig.testTimeout;
  if (testTimeout) {
    getRunnerState().testTimeout = testTimeout;
  }
  getRunnerState().maxConcurrency = globalConfig.maxConcurrency;
  getRunnerState().expand = globalConfig.expand;

  getRunnerState().randomize = globalConfig.randomize;
  getRunnerState().seed = globalConfig.seed;

  // @ts-expect-error: missing `concurrent` which is added later
  const globalsObject: Global.TestFrameworkGlobals = {
    ...globals,
    fdescribe: globals.describe.only,
    fit: globals.it.only,
    xdescribe: globals.describe.skip,
    xit: globals.it.skip,
    xtest: globals.it.skip,
  };

  addEventHandler(eventHandler);

  if (environment.handleTestEvent) {
    addEventHandler(environment.handleTestEvent.bind(environment));
  }

  jestExpect.setState({expand: globalConfig.expand});

  const runtimeGlobals: RuntimeGlobals = {
    ...globalsObject,
    expect: jestExpect,
  };
  setGlobalsForRuntime(runtimeGlobals);
  environment.global[RETRY_TIMES_SETTER] = (
    retryOptions: Circus.DescribeRetryOptions,
  ) => {
    const state = getRunnerState();
    if (state.hasStarted) {
      throw new Error(
        'Cannot set retry options after tests have started running. Retry options must be set synchronously.',
      );
    }
    state.describeRetryOptions.set(state.currentDescribeBlock, retryOptions);
  };
  environment.global[TEST_TIMEOUT_SETTER] = (timeout: number) => {
    if (!timeout) {
      return;
    }

    const context = getTestExecutionContext();
    if (context?.test) {
      context.testTimeout = timeout;
    } else {
      getRunnerState().testTimeout = timeout;
    }
    context?.onTimeoutChange?.();
  };

  if (config.injectGlobals) {
    Object.assign(environment.global, runtimeGlobals);
  }

  isSetUp = true;
  await dispatch({
    name: 'setup',
    parentProcess,
    runtimeGlobals,
    testNamePattern: globalConfig.testNamePattern,
  });

  if (config.testLocationInResults) {
    await dispatch({name: 'include_test_location_in_result'});
  }

  // Jest tests snapshotSerializers in order preceding built-in serializers.
  // Therefore, add in reverse because the last added is the first tested.
  for (const path of [...config.snapshotSerializers].reverse())
    addSerializer(localRequire(path));

  const snapshotResolver = await buildSnapshotResolver(config);
  const snapshotPath = snapshotResolver.resolveSnapshotPath(testPath);
  const snapshotState = new SnapshotState(snapshotPath, {
    expand: globalConfig.expand,
    prettierPath: config.prettierPath,
    rootDir: config.rootDir,
    snapshotFormat: config.snapshotFormat,
    updateSnapshot: globalConfig.updateSnapshot,
  });

  jestExpect.setState({snapshotState, testPath});

  addEventHandler(handleSnapshotStateAfterRetry(snapshotState));
  addEventHandler(makeFakeTimersHandler(environment));
  if (sendMessageToJest) {
    addEventHandler(
      testCaseReportHandler(
        testPath,
        sendMessageToJest,
        makeRetryErrorFormatter(config, globalConfig, testPath),
      ),
    );
  }

  addEventHandler(
    unhandledRejectionHandler(runtime, globalConfig.waitForUnhandledRejections),
  );

  // Return it back to the outer scope (test runner outside the VM).
  return {globals: globalsObject, snapshotState};
};

const addUnhandledErrors = (
  failureMessage: string | null,
  {
    unhandledErrors,
    unhandledErrorsDetailed,
  }: ReturnType<typeof makeUnhandledErrorsResult>,
  config: Config.ProjectConfig,
  globalConfig: Config.GlobalConfig,
): Pick<TestResult, 'failureMessage' | 'testExecError'> => {
  if (unhandledErrors.length === 0) {
    return {failureMessage};
  }

  return {
    failureMessage: `${failureMessage || ''}\n\n${unhandledErrorsDetailed
      .map(error => formatExecError(error, config, globalConfig))
      .join('\n')}`,
    testExecError: {
      message: '',
      stack: unhandledErrors.join('\n'),
    },
  };
};

export const collectTestsWithoutRunning = async ({
  config,
  globalConfig,
  testPath,
}: {
  config: Config.ProjectConfig;
  globalConfig: Config.GlobalConfig;
  testPath: string;
}): Promise<TestResult> => {
  const state = getRunnerState();
  const {rootDescribeBlock} = state;

  const assertionResults: Array<AssertionResult> = [];

  // Mirror the status resolution performed by an actual run (see `_runTest` in
  // `run.ts` and `parseSingleTestResult` in `utils.ts`) so collected counts
  // match what executing the suite would report — without running test bodies.
  const walk = (
    block: Circus.DescribeBlock,
    ancestors: Array<string>,
  ): void => {
    for (const child of block.children) {
      if (child.type === 'describeBlock') {
        walk(child, [...ancestors, child.name]);
        continue;
      }

      let status: Status;
      let wouldRun: true | undefined;
      if (isTestSkipped(child, state)) {
        status = 'pending';
      } else if (child.mode === 'todo') {
        status = 'todo';
      } else {
        // Test bodies are never executed in collection mode, so a selected test
        // is reported in the passed bucket and flagged as `wouldRun`.
        status = 'passed';
        wouldRun = true;
      }

      const title = child.name;
      assertionResults.push({
        ancestorTitles: [...ancestors],
        duration: null,
        failing: child.failing,
        failureDetails: [],
        failureMessages: [],
        fullName: [...ancestors, title].join(' '),
        invocations: 0,
        location: null,
        numPassingAsserts: 0,
        retryReasons: [],
        startAt: null,
        status,
        title,
        wouldRun,
      });
    }
  };
  walk(rootDescribeBlock, []);

  // `teardown` adds the rejections from loading the file to
  // `state.unhandledErrors`, but a test that is not run could handle them.
  const unhandledErrorsResult = makeUnhandledErrorsResult(
    state.unhandledErrors,
  );
  await teardown();

  const {failureMessage, testExecError} = addUnhandledErrors(
    null,
    unhandledErrorsResult,
    config,
    globalConfig,
  );

  return {
    ...makeCollectedTestResult(assertionResults, {
      displayName: config.displayName,
      testFilePath: testPath,
    }),
    failureMessage,
    testExecError: testExecError && {
      ...testExecError,
      message: unhandledErrorsResult.unhandledErrorsDetailed[0].message,
    },
  };
};

export const runAndTransformResultsToJestFormat = async ({
  config,
  globalConfig,
  setupAfterEnvPerfStats,
  testPath,
}: {
  config: Config.ProjectConfig;
  globalConfig: Config.GlobalConfig;
  testPath: string;
  setupAfterEnvPerfStats: Config.SetupAfterEnvPerfStats;
}): Promise<TestResult> => {
  const runResult: Circus.RunResult = await run();
  const formatRetryError = makeRetryErrorFormatter(
    config,
    globalConfig,
    testPath,
  );

  let numFailingTests = 0;
  let numPassingTests = 0;
  let numPendingTests = 0;
  let numTodoTests = 0;

  const assertionResults: Array<AssertionResult> = runResult.testResults.map(
    testResult => {
      // `TestCaseResult` names the same instant `startedAt`, so the field has
      // to be renamed rather than spread through.
      const {startedAt, ...assertionResult} = parseSingleTestResult(
        testResult,
        formatRetryError,
      );

      if (assertionResult.status === 'pending') {
        numPendingTests += 1;
      } else if (assertionResult.status === 'todo') {
        numTodoTests += 1;
      } else if (assertionResult.status === 'failed') {
        numFailingTests += 1;
      } else {
        numPassingTests += 1;
      }

      return {...assertionResult, startAt: startedAt};
    },
  );

  const {failureMessage, testExecError} = addUnhandledErrors(
    formatResultsErrors(assertionResults, config, globalConfig, testPath),
    runResult,
    config,
    globalConfig,
  );

  await teardown();

  const emptyTestResult = createEmptyTestResult();

  return {
    ...emptyTestResult,
    console: undefined,
    displayName: config.displayName,
    failureMessage,
    numFailingTests,
    numPassingTests,
    numPendingTests,
    numTodoTests,
    perfStats: {
      ...emptyTestResult.perfStats,
      ...setupAfterEnvPerfStats,
    },
    retriedSetups: runResult.retriedSetups,
    testExecError,
    testFilePath: testPath,
    testResults: assertionResults,
  };
};

// Fake timers that a test or its `beforeEach` hooks turn on end with the test,
// so a test that fails before `jest.useRealTimers()` doesn't break the next ones.
const makeFakeTimersHandler = (environment: JestEnvironment) => {
  // An environment can have an older version of `@jest/fake-timers`. No array
  // methods here, because the test can mock them.
  const areModernOn = () => environment.fakeTimersModern?.isFaking?.() === true;
  const areLegacyOn = () => environment.fakeTimers?.isFaking?.() === true;
  let wereActive = false;

  return (event: Circus.Event) => {
    // Concurrent tests share the timers, so none of them can turn them off.
    if (!('test' in event) || event.test?.concurrent) {
      return;
    }
    switch (event.name) {
      case 'test_start': {
        wereActive = areModernOn() || areLegacyOn();
        break;
      }
      case 'test_done': {
        if (!wereActive) {
          // The modern ones come first. If a test uses both, they put back the
          // legacy functions, which always put back the real ones.
          if (areModernOn()) {
            environment.fakeTimersModern!.useRealTimers();
          }
          if (areLegacyOn()) {
            environment.fakeTimers!.useRealTimers();
          }
          // The modern ones start with a new clock when they are turned on. The
          // legacy ones keep theirs, also if the test turned them off itself.
          if (environment.fakeTimers?.isFaking?.() === false) {
            environment.fakeTimers.reset();
          }
        }
        break;
      }
    }
  };
};

const handleSnapshotStateAfterRetry =
  (snapshotState: SnapshotState) => (event: Circus.Event) => {
    switch (event.name) {
      case 'test_retry': {
        // Clear any snapshot data that occurred in previous test run
        snapshotState.clear(event.test);
      }
    }
  };

// Exported for direct access from unit tests.
export const eventHandler = async (event: Circus.Event): Promise<void> => {
  switch (event.name) {
    case 'test_start': {
      jestExpect.setState({
        // Assertions made before the test, for example in `beforeAll`, don't
        // count for it.
        assertionCalls: 0,
        currentTestName: getTestID(event.test),
        expectedAssertionsNumber: null,
        isExpectingAssertions: false,
        numPassingAsserts: 0,
        testFailing: event.test.failing,
      });
      break;
    }
    case 'test_started': {
      const context = event.test.concurrent && getTestExecutionContext();
      if (context) {
        const matcherState = {
          ...jestExpect.getState(),
          currentTestName: getTestID(event.test),
          testFailing: event.test.failing,
        };
        jestExpect.setState({
          assertionCalls: 0,
          expectedAssertionsNumber: null,
          expectedAssertionsNumberError: undefined,
          isExpectingAssertions: false,
          isExpectingAssertionsError: undefined,
          numPassingAsserts: 0,
          suppressedErrors: [],
        });
        context.matcherState = matcherState;
      }
      break;
    }
    case 'test_done': {
      event.test.numPassingAsserts = jestExpect.getState().numPassingAsserts;
      _addSuppressedErrors(event.test);
      _addExpectedAssertionErrors(event.test);
      break;
    }
  }
};

const _addExpectedAssertionErrors = (test: Circus.TestEntry) => {
  const {isExpectingAssertions} = jestExpect.getState();
  const failures = jestExpect.extractExpectedAssertionsErrors();
  // Only show errors from `expect.hasAssertions()` when no other failure has happened.
  if (!isExpectingAssertions || test.errors.length === 0) {
    test.errors.push(...failures.map(failure => failure.error));
  }
};

// Get suppressed errors from ``jest-matchers`` that weren't throw during
// test execution and add them to the test result, potentially failing
// a passing test.
const _addSuppressedErrors = (test: Circus.TestEntry) => {
  const {suppressedErrors} = jestExpect.getState();
  jestExpect.setState({suppressedErrors: []});
  if (suppressedErrors.length > 0) {
    test.errors.push(...suppressedErrors);
  }
};
