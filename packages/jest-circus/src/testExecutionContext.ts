/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {AsyncLocalStorage} from 'node:async_hooks';
import type {MatcherState} from '@jest/expect';
import type {Circus} from '@jest/types';

export type DescribeRetryAttemptContext = {
  errorsBeforeAttempt: Map<Circus.TestEntry, number>;
  hasExternalExpectState: boolean;
  numRetriesAvailable: number;
  processErrorGenerationBeforeAttempt: number;
  unhandledErrorsBeforeAttempt: number;
};

type TestExecutionContext = {
  hook?: Circus.Hook;
  matcherState?: MatcherState;
  numRetriesAvailable?: number;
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
const activeDescribeRetryAttempts: Array<
  DescribeRetryAttemptContext | undefined
> = [];

export const getTestExecutionContext = (): TestExecutionContext | undefined => {
  const id = testExecutionContext.getStore();
  return id === undefined ? undefined : contexts.get(id);
};

export const runInTestExecutionContext = <T>(
  context: TestExecutionContext,
  callback: () => T,
): T => {
  const id = nextContextId++;
  contexts.set(id, context);
  return testExecutionContext.run(id, callback);
};

// This module is evaluated once per test file. Before Node 24, an enabled
// `AsyncLocalStorage` adds work to every promise created afterwards until
// `disable()` is called, so a worker would get slower with every file.
export const disableTestExecutionContext = (): void => {
  activeDescribeRetryAttempts.length = 0;
  testExecutionContext.disable();
};

export const startDescribeRetryAttempt = (
  attempt?: DescribeRetryAttemptContext,
): void => {
  activeDescribeRetryAttempts.push(attempt);
};

export const finishDescribeRetryAttempt = (): void => {
  activeDescribeRetryAttempts.pop();
};

export const hasActiveDescribeRetryAttempt = (): boolean =>
  activeDescribeRetryAttempts.length > 0;

export const willCurrentTestRetry = (
  test: Circus.TestEntry,
  state: Circus.State,
): boolean => {
  if (
    test.status === 'skip' ||
    test.status === 'todo' ||
    test.errors.length === 0
  ) {
    return false;
  }

  const context = getTestExecutionContext();
  if (context?.test === test && (context.numRetriesAvailable ?? 0) > 0) {
    return true;
  }

  return activeDescribeRetryAttempts.some(attempt => {
    if (!attempt || attempt.numRetriesAvailable <= 0) {
      return false;
    }
    const errorStart = attempt.errorsBeforeAttempt.get(test);
    if (errorStart === undefined || test.errors.length <= errorStart) {
      return false;
    }
    return (
      !attempt.hasExternalExpectState &&
      state.processErrorGeneration ===
        attempt.processErrorGenerationBeforeAttempt &&
      state.unhandledErrors.length === attempt.unhandledErrorsBeforeAttempt
    );
  });
};
