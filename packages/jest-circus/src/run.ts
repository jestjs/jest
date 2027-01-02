/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import pLimit from 'p-limit';
import {jestExpect} from '@jest/expect';
import type {Circus, Global} from '@jest/types';
import {invariant} from 'jest-util';
import {formatShortStacks, formatStacks} from './definitionStacks';
import {
  ignorePendingAssertions,
  takeAssertionErrors,
} from './pendingAssertions';
import shuffleArray, {
  type RandomNumberGenerator,
  rngBuilder,
} from './shuffleArray';
import {dispatch, getState} from './state';
import {
  finishDescribeRetryAttempt,
  getTestExecutionContext,
  runInTestExecutionContext,
  startDescribeRetryAttempt,
} from './testExecutionContext';
import {RETRY_IMMEDIATELY, RETRY_TIMES, WAIT_BEFORE_RETRY} from './types';
import {
  addErrorToEachTestUnderDescribe,
  callAsyncCircusFn,
  getAllHooksForDescribe,
  getEachHooksForTest,
  getTestID,
  isNestedDescribe,
  isTestSkipped,
  makeRunResult,
} from './utils';

// Global values can be overwritten by mocks or tests. We'll capture
// the original values in the variables before we require any files.
const {setTimeout} = globalThis;

type DescribeRetryAttempt = {
  errorsBeforeAttempt: Map<Circus.TestEntry, number>;
  expectStateBeforeAttempt: {
    currentTestName: string | undefined;
    testFailing: boolean | undefined;
  };
  hasExternalExpectState: boolean;
  processErrorGenerationBeforeAttempt: number;
  unhandledErrorsBeforeAttempt: number;
};

type RunContext = {
  blocksWithFailedSetup: Map<Circus.TestEntry, Circus.DescribeBlock>;
  insideDescribeRetry: boolean;
  rng: RandomNumberGenerator | undefined;
  /** Whether a `beforeAll` hook of an enclosing block failed. */
  setupFailed: boolean;
  shuffledDescribeBlocks: WeakSet<Circus.DescribeBlock>;
};

const run = async (): Promise<Circus.RunResult> => {
  const {rootDescribeBlock, seed, randomize} = getState();
  jestExpect.setState({
    currentConcurrentTestName: () => {
      const test = getTestExecutionContext()?.test;
      return test ? getTestID(test) : undefined;
    },
    currentConcurrentTestState: () => getTestExecutionContext()?.matcherState,
    currentPendingAssertions: () =>
      getTestExecutionContext()?.pendingAssertions,
    currentTestIdentity: () => {
      return getTestExecutionContext()?.test;
    },
  });
  const rng = randomize ? rngBuilder(seed) : undefined;
  await dispatch({name: 'run_start'});
  await _runTestsForDescribeBlock(rootDescribeBlock, {
    blocksWithFailedSetup: new Map(),
    insideDescribeRetry: false,
    rng,
    setupFailed: false,
    shuffledDescribeBlocks: new WeakSet(),
  });
  await dispatch({name: 'run_finish'});
  return makeRunResult(
    getState().rootDescribeBlock,
    getState().unhandledErrors,
  );
};

function* regroupConcurrentChildren(
  children: Array<Circus.DescribeBlock | Circus.TestEntry>,
) {
  const concurrentTests = children.filter(
    (child): child is Circus.TestEntry =>
      child.type === 'test' && child.concurrent,
  );
  if (concurrentTests.length === 0) {
    yield* children;
    return;
  }
  let collectedConcurrent = false;
  for (const child of children) {
    if (child.type === 'test' && child.concurrent) {
      if (!collectedConcurrent) {
        collectedConcurrent = true;
        yield {tests: concurrentTests, type: 'test-concurrent' as const};
      }
    } else {
      yield child;
    }
  }
}

const _runTestsForDescribeBlock = async (
  describeBlock: Circus.DescribeBlock,
  runContext: RunContext,
): Promise<void> => {
  await _runDescribeBlockWithRetries(describeBlock, runContext);

  // A retry of an enclosing describe calls these functions again.
  if (runContext.insideDescribeRetry) {
    return;
  }
  releaseFunctions(describeBlock);
  if (getState().describeRetryOptions.has(describeBlock)) {
    releaseNestedFunctions(describeBlock);
  }
};

// The state outlives the describe, so it would keep everything these functions
// close over in memory until the test file ends.
const releaseFunctions = (describeBlock: Circus.DescribeBlock): void => {
  for (const hook of describeBlock.hooks) {
    hook.fn = undefined;
  }
  for (const child of describeBlock.children) {
    if (child.type === 'test') {
      child.fn = undefined;
    }
  }
  if (isNestedDescribe(describeBlock)) {
    releaseStackFrames(describeBlock);
  }
};

const releaseStackFrames = (describeBlock: Circus.DescribeBlock): void => {
  const {children, hooks} = describeBlock;
  const failed: Array<Circus.Exception> = [];
  const passed: Array<Circus.Exception> = [];

  if (hooks.length > 0) {
    const mayHaveFailedHook =
      getState().unhandledErrors.length > 0 ||
      getTestsForDescribeBlock(describeBlock).some(hasFailedAttempt);
    const hookErrors = mayHaveFailedHook ? failed : passed;
    hookErrors.push(...hooks.map(hook => hook.asyncError));
  }
  for (const child of children) {
    if (child.type !== 'test') {
      continue;
    }

    const testErrors = hasFailedAttempt(child) ? failed : passed;
    testErrors.push(child.asyncError);
  }

  // The rows of a `test.failing.each` share one error, so a failed row must
  // format it first.
  formatStacks(failed);
  formatShortStacks(passed);
};

const hasFailedAttempt = (test: Circus.TestEntry): boolean =>
  test.errors.length > 0 || test.retryReasons.length > 0;

const releaseNestedFunctions = (describeBlock: Circus.DescribeBlock): void => {
  for (const child of describeBlock.children) {
    if (child.type !== 'describeBlock') {
      continue;
    }

    releaseFunctions(child);
    releaseNestedFunctions(child);
  }
};

const _runDescribeBlockWithRetries = async (
  describeBlock: Circus.DescribeBlock,
  runContext: RunContext,
): Promise<void> => {
  const state = getState();
  const retryOptions = state.describeRetryOptions.get(describeBlock);
  if (!retryOptions) {
    await _runTestsForDescribeBlockOnce(describeBlock, runContext);
    return;
  }

  let numRetriesAvailable =
    // eslint-disable-next-line unicorn/prefer-math-trunc -- `Infinity` must not retry forever
    Number.parseInt(String(retryOptions.numRetries), 10) || 0;
  const tests = getTestsForDescribeBlock(describeBlock);
  while (true) {
    const {currentTestName, suppressedErrors, testFailing} =
      jestExpect.getState();
    const retryAttempt: DescribeRetryAttempt = {
      errorsBeforeAttempt: new Map(
        tests.map(test => [test, test.errors.length] as const),
      ),
      expectStateBeforeAttempt: {currentTestName, testFailing},
      hasExternalExpectState: suppressedErrors.length > 0,
      processErrorGenerationBeforeAttempt: state.processErrorGeneration,
      unhandledErrorsBeforeAttempt: state.unhandledErrors.length,
    };
    startDescribeRetryAttempt();
    try {
      await _runTestsForDescribeBlockOnce(describeBlock, {
        ...runContext,
        insideDescribeRetry: true,
      });
    } finally {
      finishDescribeRetryAttempt();
    }

    const hasErrors = hasErrorsAddedDuringAttempt(retryAttempt);
    const nonRetryable =
      retryAttempt.hasExternalExpectState ||
      state.processErrorGeneration >
        retryAttempt.processErrorGenerationBeforeAttempt ||
      state.unhandledErrors.length > retryAttempt.unhandledErrorsBeforeAttempt;
    if (!hasErrors || nonRetryable || numRetriesAvailable <= 0) {
      return;
    }

    const logErrorsBeforeRetry = retryOptions.logErrorsBeforeRetry ?? false;
    clearTestErrors(retryAttempt, logErrorsBeforeRetry, runContext);
    const snapshotState = jestExpect.getState().snapshotState;
    if (snapshotState) {
      for (const test of tests) {
        snapshotState.clear(test);
      }
    }
    jestExpect.setState(retryAttempt.expectStateBeforeAttempt);
    await dispatch({describeBlock, name: 'describe_retry'});

    if ((retryOptions.waitBeforeRetry ?? 0) > 0) {
      await new Promise(resolve =>
        setTimeout(resolve, retryOptions.waitBeforeRetry),
      );
    }

    numRetriesAvailable--;
  }
};

const clearTestErrors = (
  retryAttempt: DescribeRetryAttempt,
  logErrorsBeforeRetry: boolean,
  {blocksWithFailedSetup}: RunContext,
): void => {
  const retriedBlocks = new Set<Circus.DescribeBlock>();
  for (const [test, errorStart] of retryAttempt.errorsBeforeAttempt) {
    const errors = test.errors.slice(errorStart);
    // With an earlier error, a block around this one failed, not this attempt.
    if (errorStart === 0 && errors.length > 0) {
      const describeBlock = blocksWithFailedSetup.get(test);
      if (describeBlock) {
        retriedBlocks.add(describeBlock);
        blocksWithFailedSetup.delete(test);
      } else {
        test.failedAttempts += 1;
      }
    }
    if (logErrorsBeforeRetry) {
      test.retryReasons.push(...errors);
    }
    test.errors = test.errors.slice(0, errorStart);
  }
  for (const describeBlock of retriedBlocks) {
    describeBlock.failedSetups += 1;
  }
};

const hasErrorsAddedDuringAttempt = (
  retryAttempt: DescribeRetryAttempt,
): boolean => {
  for (const [test, errorStart] of retryAttempt.errorsBeforeAttempt) {
    if (test.errors.length > errorStart) {
      return true;
    }
  }
  return false;
};

const getTestsForDescribeBlock = (
  describeBlock: Circus.DescribeBlock,
): Array<Circus.TestEntry> => {
  const tests: Array<Circus.TestEntry> = [];
  const children: Array<Circus.DescribeBlock | Circus.TestEntry> = [
    describeBlock,
  ];

  while (children.length > 0) {
    const child = children.pop();
    if (!child) {
      continue;
    }

    if (child.type === 'describeBlock') {
      for (let index = child.children.length - 1; index >= 0; index--) {
        children.push(child.children[index]);
      }
    } else {
      tests.push(child);
    }
  }
  return tests;
};

const takeNewSuppressedErrors = (
  suppressedErrorsBeforeHook: number,
): Array<Circus.Exception> => {
  const {suppressedErrors} = jestExpect.getState();
  const newSuppressedErrors = suppressedErrors.slice(
    suppressedErrorsBeforeHook,
  );
  // Not a new list, since code that outlives its test keeps using this one.
  suppressedErrors.length = suppressedErrorsBeforeHook;
  return newSuppressedErrors;
};

const _runTestsForDescribeBlockOnce = async (
  describeBlock: Circus.DescribeBlock,
  runContext: RunContext,
) => {
  await dispatch({describeBlock, name: 'run_describe_start'});
  const {beforeAll, afterAll} = getAllHooksForDescribe(describeBlock);

  const isSkipped = describeBlock.mode === 'skip';
  // After a failure none of the tests run, so there is nothing left to set up.
  let {setupFailed} = runContext;

  if (!isSkipped) {
    const tests = runContext.insideDescribeRetry
      ? getTestsForDescribeBlock(describeBlock)
      : [];
    const hadErrors = tests.some(test => test.errors.length > 0);
    for (const hook of beforeAll) {
      // An error in an `afterAll` hook ends the retries of a describe block, so
      // while it retries, set up everything these hooks may clean up.
      if (
        setupFailed &&
        (runContext.setupFailed || !runContext.insideDescribeRetry)
      ) {
        break;
      }
      const trackSuppressedErrors = runContext.insideDescribeRetry;
      const suppressedErrorsBeforeHook = trackSuppressedErrors
        ? jestExpect.getState().suppressedErrors.length
        : undefined;
      const passed = await _callCircusHookForDescribe(describeBlock, hook);
      if (!passed) {
        setupFailed = true;
      }
      if (suppressedErrorsBeforeHook !== undefined) {
        for (const error of takeNewSuppressedErrors(
          suppressedErrorsBeforeHook,
        )) {
          addErrorToEachTestUnderDescribe(describeBlock, error);
        }
      }
    }
    const hasErrors = tests.some(test => test.errors.length > 0);
    describeBlock.setupPassed = !hasErrors;
    if (!hadErrors && hasErrors) {
      for (const test of tests) {
        runContext.blocksWithFailedSetup.set(test, describeBlock);
      }
    }
  }

  // Tests that fail and are retried we run after other tests
  const retryTimes =
    Number.parseInt((globalThis as Global.Global)[RETRY_TIMES] as string, 10) ||
    0;
  const hasRetryTimes = retryTimes > 0 && !runContext.insideDescribeRetry;

  const waitBeforeRetry =
    Number.parseInt(
      (globalThis as Global.Global)[WAIT_BEFORE_RETRY] as string,
      10,
    ) || 0;

  const retryImmediately: boolean =
    ((globalThis as Global.Global)[RETRY_IMMEDIATELY] as any) || false;

  const deferredRetryTests: Array<Circus.TestEntry> = [];

  if (runContext.rng && !runContext.shuffledDescribeBlocks.has(describeBlock)) {
    describeBlock.children = shuffleArray(
      describeBlock.children,
      runContext.rng,
    );
    runContext.shuffledDescribeBlocks.add(describeBlock);
  }

  // Regroup concurrent tests as a single "sequential" unit
  const children = regroupConcurrentChildren(describeBlock.children);

  const rerunTest = async (test: Circus.TestEntry) => {
    let numRetriesAvailable = retryTimes;

    while (numRetriesAvailable > 0 && test.errors.length > 0) {
      // Clear errors so retries occur
      await dispatch({name: 'test_retry', test});

      if (waitBeforeRetry > 0) {
        await new Promise(resolve => setTimeout(resolve, waitBeforeRetry));
      }

      await _runTest(test, isSkipped, setupFailed);
      numRetriesAvailable--;
    }
  };

  const handleRetry = async (
    test: Circus.TestEntry,
    hasErrorsBeforeTestRun: boolean,
    hasRetryTimes: boolean,
  ) => {
    // no retry if the test passed or had errors before the test ran
    if (hasErrorsBeforeTestRun || !hasRetryTimes || test.errors.length === 0) {
      return;
    }

    if (!retryImmediately) {
      deferredRetryTests.push(test);
      return;
    }

    // If immediate retry is set, we retry the test immediately after the first run
    await rerunTest(test);
  };
  const runTestWithContext = async (child: Circus.TestEntry) => {
    const hasErrorsBeforeTestRun = child.errors.length > 0;
    await _runTest(child, isSkipped, setupFailed);
    await handleRetry(child, hasErrorsBeforeTestRun, hasRetryTimes);
  };

  for (const child of children) {
    switch (child.type) {
      case 'describeBlock': {
        await _runTestsForDescribeBlock(child, {...runContext, setupFailed});
        break;
      }
      case 'test': {
        await runTestWithContext(child);
        break;
      }
      case 'test-concurrent': {
        await dispatch({
          describeBlock,
          name: 'concurrent_tests_start',
          tests: child.tests,
        });
        const concurrencyLimiter = pLimit(getState().maxConcurrency);
        const tasks = child.tests.map(concurrentTest =>
          concurrencyLimiter(() => runTestWithContext(concurrentTest)),
        );
        await Promise.all(tasks);
        await dispatch({
          describeBlock,
          name: 'concurrent_tests_end',
          tests: child.tests,
        });
        break;
      }
    }
  }

  // Re-run failed tests n-times if configured
  for (const test of deferredRetryTests) {
    await rerunTest(test);
  }

  // The block's own `afterAll` hooks still clean up what its `beforeAll` hooks
  // did before one of them failed.
  if (!isSkipped && !runContext.setupFailed) {
    for (const hook of afterAll) {
      const trackSuppressedErrors = runContext.insideDescribeRetry;
      const suppressedErrorsBeforeHook = trackSuppressedErrors
        ? jestExpect.getState().suppressedErrors.length
        : undefined;
      await _callCircusHookForDescribe(describeBlock, hook);
      if (suppressedErrorsBeforeHook !== undefined) {
        for (const error of takeNewSuppressedErrors(
          suppressedErrorsBeforeHook,
        )) {
          getState().unhandledErrors.push(error);
        }
      }
    }
  }

  await dispatch({describeBlock, name: 'run_describe_finish'});
};

const _runTest = async (
  test: Circus.TestEntry,
  parentSkipped: boolean,
  setupFailed: boolean,
): Promise<void> =>
  runInTestExecutionContext({pendingAssertions: [], test}, () =>
    _runTestInContext(test, parentSkipped, setupFailed),
  );

const _runTestInContext = async (
  test: Circus.TestEntry,
  parentSkipped: boolean,
  setupFailed: boolean,
): Promise<void> => {
  await dispatch({name: 'test_start', test});

  if (isTestSkipped(test, getState(), parentSkipped)) {
    await dispatch({name: 'test_skip', test});
    return;
  }

  if (test.mode === 'todo') {
    await dispatch({name: 'test_todo', test});
    return;
  }

  await dispatch({name: 'test_started', test});

  const testContext = Object.create(null);
  const {afterEach, beforeEach} = getEachHooksForTest(test);

  for (const hook of beforeEach) {
    if (test.errors.length > 0) {
      // If any of the before hooks failed already, we don't run any
      // hooks after that.
      break;
    }
    await _callCircusHook({hook, test, testContext});
  }

  await _callCircusTest(test, testContext);

  if (!setupFailed) {
    for (const hook of afterEach) {
      await _callCircusHook({hook, test, testContext});
    }
  }

  // `afterAll` hooks should not affect test status (pass or fail), because if
  // we had a global `afterAll` hook it would block all existing tests until
  // this hook is executed. So we dispatch `test_done` right away.
  await dispatch({name: 'test_done', test});
};

const _callCircusHook = async ({
  hook,
  test,
  describeBlock,
  testContext = {},
}: {
  hook: Circus.Hook;
  describeBlock?: Circus.DescribeBlock;
  test?: Circus.TestEntry;
  testContext?: Circus.TestContext;
}): Promise<boolean> => {
  await dispatch({hook, name: 'hook_start'});

  if (!test) {
    // Assertions made before the hook don't count for it.
    jestExpect.extractExpectedAssertionsErrors();
  }

  const errors: Array<Circus.Exception> = [];
  try {
    await callAsyncCircusFn(hook, testContext, {isHook: true});
  } catch (error) {
    errors.push(error);
  }
  if (!test) {
    // Assertions of a `beforeEach` or `afterEach` belong to the test.
    const hasThrown = errors.length > 0;
    const assertionErrors = takeAssertionErrors('hook', hasThrown);
    if (!hasThrown) {
      errors.push(...assertionErrors);
    }
  }

  if (errors.length === 0) {
    try {
      await dispatch({describeBlock, hook, name: 'hook_success', test});
    } catch (error) {
      // An event handler of the environment can throw.
      errors.push(error);
    }
  }
  for (const error of errors) {
    await dispatch({describeBlock, error, hook, name: 'hook_failure', test});
  }
  return errors.length === 0;
};

// A `beforeEach` or `afterEach` hook needs no context: it runs in its test's.
const _callCircusHookForDescribe = async (
  describeBlock: Circus.DescribeBlock,
  hook: Circus.Hook,
): Promise<boolean> =>
  runInTestExecutionContext({hook, pendingAssertions: []}, () =>
    _callCircusHook({describeBlock, hook}),
  );

const _callCircusTest = async (
  test: Circus.TestEntry,
  testContext: Circus.TestContext,
): Promise<void> => {
  await dispatch({name: 'test_fn_start', test});
  invariant(test.fn, "Tests with no 'fn' should have 'mode' set to 'skipped'");

  if (test.errors.length > 0) {
    return; // We don't run the test if there's already an error in before hooks.
  }

  const firstPendingIndex =
    getTestExecutionContext()?.pendingAssertions?.length ?? 0;
  try {
    await callAsyncCircusFn(test, testContext, {isHook: false});
    if (test.failing) {
      test.asyncError.message =
        'Failing test passed even though it was supposed to fail. Remove `.failing` to remove error.';
      await dispatch({
        error: test.asyncError,
        name: 'test_fn_failure',
        test,
      });
    } else {
      await dispatch({name: 'test_fn_success', test});
    }
  } catch (error) {
    if (test.failing) {
      ignorePendingAssertions(firstPendingIndex);
      await dispatch({name: 'test_fn_success', test});
    } else {
      await dispatch({error, name: 'test_fn_failure', test});
    }
  }
};

export default run;
