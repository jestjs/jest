/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {setImmediate} from 'node:timers/promises';
import type {Circus, Global} from '@jest/types';
import type Runtime from 'jest-runtime';
import {invariant} from 'jest-util';
import {UnhandledPromiseRejection} from './UnhandledPromiseRejection';
import {RETRY_TIMES} from './types';
import {addErrorToEachTestUnderDescribe} from './utils';

// Global values can be overwritten by mocks or tests. We'll capture
// the original values in the variables before we require any files.
const {setTimeout} = globalThis;

const untilNextEventLoopTurn = async () => {
  return new Promise(resolve => {
    setTimeout(resolve, 0);
  });
};

const takeUnhandledRejectionErrors = (
  state: Circus.State,
  errorsByPromise: Map<Promise<unknown>, Circus.Exception>,
): Array<Circus.Exception> => {
  if (errorsByPromise.size === 0) {
    return [];
  }
  const errors = Array.from(
    errorsByPromise.values(),
    reason => new UnhandledPromiseRejection(reason),
  );
  for (const promise of errorsByPromise.keys()) {
    state.unhandledRejectionErrorByPromiseTarget.delete(promise);
  }
  errorsByPromise.clear();
  return errors;
};

const addPendingHookRejections = (
  state: Circus.State,
  hook: Circus.Hook,
): void => {
  const errorsByPromise =
    state.unhandledRejectionErrorByPromiseByHook.get(hook);
  if (!errorsByPromise) {
    return;
  }

  const errors = takeUnhandledRejectionErrors(state, errorsByPromise);
  state.unhandledRejectionErrorByPromiseByHook.delete(hook);
  for (const error of errors) {
    if (hook.type === 'beforeAll') {
      addErrorToEachTestUnderDescribe(hook.parent, error, hook.asyncError);
    } else if (hook.type === 'afterAll') {
      state.unhandledErrors.push([error, hook.asyncError]);
    }
  }
};

const addPendingTestRejections = (
  state: Circus.State,
  test: Circus.TestEntry,
): void => {
  for (const error of takeUnhandledRejectionErrors(
    state,
    test.unhandledRejectionErrorByPromise,
  )) {
    test.errors.push([error, test.asyncError]);
  }
};

const addPendingHookRejectionsUnderDescribe = (
  state: Circus.State,
  describeBlock: Circus.DescribeBlock,
): void => {
  for (const hook of describeBlock.hooks) {
    addPendingHookRejections(state, hook);
  }
  for (const child of describeBlock.children) {
    if (child.type === 'describeBlock') {
      addPendingHookRejectionsUnderDescribe(state, child);
    }
  }
};

const addPendingTestRejectionsUnderDescribe = (
  state: Circus.State,
  describeBlock: Circus.DescribeBlock,
): void => {
  for (const child of describeBlock.children) {
    if (child.type === 'describeBlock') {
      addPendingTestRejectionsUnderDescribe(state, child);
    } else {
      addPendingTestRejections(state, child);
    }
  }
};

export const unhandledRejectionHandler = (
  runtime: Runtime,
  waitForUnhandledRejections: boolean,
): Circus.EventHandler => {
  let hasFailedTest = false;

  return async (event, state) => {
    if (event.name === 'hook_start') {
      runtime.enterTestCode();
    } else if (event.name === 'hook_success' || event.name === 'hook_failure') {
      runtime.leaveTestCode();

      if (waitForUnhandledRejections) {
        // We need to give event loop the time to actually execute `rejectionHandled`, `uncaughtException` or `unhandledRejection` events
        await untilNextEventLoopTurn();
      }

      const {test, describeBlock, hook} = event;
      const {asyncError, type} = hook;
      const errorsByPromise =
        state.unhandledRejectionErrorByPromiseByHook.get(hook) ?? new Map();
      const errors = takeUnhandledRejectionErrors(state, errorsByPromise);
      state.unhandledRejectionErrorByPromiseByHook.delete(hook);

      if (type === 'beforeAll') {
        invariant(describeBlock, 'always present for `*All` hooks');
        for (const error of errors) {
          addErrorToEachTestUnderDescribe(describeBlock, error, asyncError);
        }
      } else if (type === 'afterAll') {
        // Attaching `afterAll` errors to each test makes execution flow
        // too complicated, so we'll consider them to be global.
        for (const error of errors) {
          const hookError: Circus.Exception = [error, asyncError];
          state.unhandledErrors.push(hookError);
        }
      } else {
        invariant(test, 'always present for `*Each` hooks');
        for (const error of takeUnhandledRejectionErrors(
          state,
          test.unhandledRejectionErrorByPromise,
        )) {
          const hookError: Circus.Exception = [error, asyncError];
          test.errors.push(hookError);
        }
      }
    } else if (event.name === 'test_fn_start') {
      if (event.test.errors.length === 0) {
        runtime.enterTestCode();
      }
    } else if (
      event.name === 'test_fn_success' ||
      event.name === 'test_fn_failure'
    ) {
      runtime.leaveTestCode();

      if (waitForUnhandledRejections) {
        // We need to give event loop the time to actually execute `rejectionHandled`, `uncaughtException` or `unhandledRejection` events
        await untilNextEventLoopTurn();
      }

      const {test} = event;
      invariant(test, 'always present for `*Each` hooks');

      for (const error of takeUnhandledRejectionErrors(
        state,
        test.unhandledRejectionErrorByPromise,
      )) {
        const testError: Circus.Exception = [error, event.test.asyncError];
        test.errors.push(testError);
      }
    } else if (event.name === 'test_done' && event.test.errors.length > 0) {
      hasFailedTest = true;
      if (
        !waitForUnhandledRejections &&
        (globalThis as Global.Global)[RETRY_TIMES]
      ) {
        // A retry reuses this test entry. Keep the rejection on the failed attempt.
        await setImmediate();
        addPendingTestRejections(state, event.test);
      }
    } else if (event.name === 'run_describe_finish') {
      if (waitForUnhandledRejections) {
        await untilNextEventLoopTurn();
      } else if (
        (hasFailedTest || state.unhandledErrors.length > 0) &&
        (event.describeBlock === state.rootDescribeBlock ||
          state.describeRetryOptions.has(event.describeBlock))
      ) {
        // A failure can prevent a rejection handler from being attached. Give
        // Node a turn after cleanup, before teardown removes our listeners.
        await setImmediate();
      }

      addPendingHookRejectionsUnderDescribe(state, event.describeBlock);
      addPendingTestRejectionsUnderDescribe(state, event.describeBlock);
    } else if (event.name === 'run_finish' || event.name === 'teardown') {
      if (waitForUnhandledRejections) {
        // We need to give event loop the time to actually execute `rejectionHandled`, `uncaughtException` or `unhandledRejection` events
        await untilNextEventLoopTurn();
      }

      state.unhandledErrors.push(
        ...takeUnhandledRejectionErrors(
          state,
          state.unhandledRejectionErrorByPromise,
        ),
      );
    }
  };
};
