/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {AsyncLocalStorage} from 'node:async_hooks';
import type {MatcherState} from '@jest/expect';
import type {Circus, Global} from '@jest/types';
import {LOG_ERRORS_BEFORE_RETRY} from './types';

type TestExecutionContext = {
  attemptRejections?: Circus.TestEntry['unhandledRejectionErrorByPromise'];
  hook?: Circus.Hook;
  matcherState?: MatcherState;
  // Restarts the timer of the test or hook that is running.
  onTimeoutChange?: () => void;
  test?: Circus.TestEntry;
  // Set by `jest.setTimeout()`, for this test and its hooks only.
  testTimeout?: number;
};

// A socket or timer keeps the store it was created in and can outlive the test
// file. Any object would keep the file's realm alive, so the store is a number.
const testExecutionContext = new AsyncLocalStorage<number>();
const contexts = new Map<number, TestExecutionContext>();
let nextContextId = 0;
let activeDescribeRetryAttempts = 0;

export const getTestExecutionContext = (): TestExecutionContext | undefined => {
  const id = testExecutionContext.getStore();
  return id === undefined ? undefined : contexts.get(id);
};

export const runInTestExecutionContext = <T>(
  context: TestExecutionContext,
  callback: () => T,
): T => {
  const id = nextContextId++;
  // Node may report this attempt's rejection after a retry has started.
  context.attemptRejections = context.test?.unhandledRejectionErrorByPromise;
  contexts.set(id, context);
  return testExecutionContext.run(id, callback);
};

// This module is evaluated once per test file. Before Node 24, an enabled
// `AsyncLocalStorage` adds work to every promise created afterwards until
// `disable()` is called, so a worker would get slower with every file.
export const disableTestExecutionContext = (): void => {
  testExecutionContext.disable();
};

export const shouldLogErrorsBeforeRetry = (): boolean =>
  Boolean((globalThis as Global.Global)[LOG_ERRORS_BEFORE_RETRY]);

export const startDescribeRetryAttempt = (): void => {
  activeDescribeRetryAttempts++;
};

export const finishDescribeRetryAttempt = (): void => {
  activeDescribeRetryAttempts--;
};

export const hasActiveDescribeRetryAttempt = (): boolean =>
  activeDescribeRetryAttempts > 0;
