/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {AsyncLocalStorage} from 'node:async_hooks';
import type {Circus} from '@jest/types';

type TestExecutionContext = {
  describeBlock?: Circus.DescribeBlock;
  hook?: Circus.Hook;
  test?: Circus.TestEntry;
};

const testExecutionContext = new AsyncLocalStorage<TestExecutionContext>();
const contexts = new Set<TestExecutionContext>();
let activeDescribeRetryAttempts = 0;

export const getTestExecutionContext = (): TestExecutionContext | undefined =>
  testExecutionContext.getStore();

export const runInTestExecutionContext = <T>(
  context: TestExecutionContext,
  callback: () => T,
): T => {
  const store = {...testExecutionContext.getStore(), ...context};
  contexts.add(store);
  return testExecutionContext.run(store, callback);
};

// This module is evaluated once per test file. Before Node 24, an enabled
// `AsyncLocalStorage` adds work to every promise created afterwards until
// `disable()` is called, so a worker would get slower with every file.
//
// Sockets and timers opened by a test keep the store they were created in, and
// can outlive the test file. Emptying the stores lets the tests, and through
// their unformatted stack traces the whole runtime, be collected anyway.
export const disableTestExecutionContext = (): void => {
  testExecutionContext.disable();
  for (const store of contexts) {
    store.describeBlock = undefined;
    store.hook = undefined;
    store.test = undefined;
  }
  contexts.clear();
};

export const startDescribeRetryAttempt = (): void => {
  activeDescribeRetryAttempts++;
};

export const finishDescribeRetryAttempt = (): void => {
  activeDescribeRetryAttempts--;
};

export const hasActiveDescribeRetryAttempt = (): boolean =>
  activeDescribeRetryAttempts > 0;
