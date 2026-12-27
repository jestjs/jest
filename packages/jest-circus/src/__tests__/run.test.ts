/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {afterEach, beforeEach, expect, jest, test} from '@jest/globals';
import {jestExpect} from '@jest/expect';
import type {Circus, Global} from '@jest/types';
import {
  afterAll as circusAfterAll,
  afterEach as circusAfterEach,
  beforeAll as circusBeforeAll,
  beforeEach as circusBeforeEach,
  describe as circusDescribe,
  test as circusTest,
} from '../index';
import run from '../run';
import {getState, resetState} from '../state';
import {RETRY_TIMES} from '../types';

let originalRetryTimes: unknown;

beforeEach(() => {
  resetState();
  originalRetryTimes = (globalThis as Global.Global)[RETRY_TIMES];
  (globalThis as Global.Global)[RETRY_TIMES] = '1';
});

afterEach(() => {
  if (originalRetryTimes === undefined) {
    Reflect.deleteProperty(globalThis, RETRY_TIMES);
  } else {
    (globalThis as Global.Global)[RETRY_TIMES] = originalRetryTimes;
  }
});

test('only attaches beforeAll errors to runnable tests', async () => {
  const error = new Error('setup failed');
  circusBeforeAll(() => {
    throw error;
  });
  circusTest('first', () => {});
  circusTest.skip('skipped', () => {});
  circusDescribe('nested', () => {
    circusTest.todo('later');
    circusTest('second', () => {});
  });

  const {testResults} = await run();

  expect(testResults).toMatchObject([
    {errorsDetailed: [error], status: 'done'},
    {errorsDetailed: [], status: 'skip'},
    {errorsDetailed: [], status: 'todo'},
    {errorsDetailed: [error], status: 'done'},
  ]);
});

test('respects focus, skipped blocks and name filters when reporting beforeAll errors', async () => {
  getState().testNamePattern = /selected/;
  const error = new Error('setup failed');
  circusBeforeAll(() => {
    throw error;
  });
  circusTest.only('selected', () => {});
  circusTest.only('filtered out', () => {});
  circusTest('selected but unfocused', () => {});
  circusTest.todo('selected todo');
  circusTest.todo('filtered todo');
  circusDescribe.skip('skipped block', () => {
    circusTest.only('selected', () => {});
  });

  const {testResults} = await run();

  expect(testResults).toMatchObject([
    {errorsDetailed: [error], status: 'done'},
    {errorsDetailed: [], status: 'skip'},
    {errorsDetailed: [], status: 'skip'},
    {errorsDetailed: [], status: 'todo'},
    {errorsDetailed: [], status: 'skip'},
    {errorsDetailed: [], status: 'skip'},
  ]);
});

test('keeps suppressed beforeAll errors off skipped tests during describe retries', async () => {
  const {describeRetryOptions, rootDescribeBlock} = getState();
  describeRetryOptions.set(rootDescribeBlock, {
    logErrorsBeforeRetry: true,
    numRetries: 1,
  });
  const error = new Error('setup failed');
  circusBeforeAll(() => {
    jestExpect.getState().suppressedErrors.push(error);
  });
  circusTest('active', () => {});
  circusTest.skip('skipped', () => {});

  const {testResults} = await run();

  expect(testResults).toMatchObject([
    {errorsDetailed: [error], retryReasonsDetailed: [error]},
    {errorsDetailed: [], retryReasonsDetailed: [], status: 'skip'},
  ]);
});

test('skips beforeAll and afterAll when there are only todo tests', async () => {
  const hook = jest.fn<() => void>();
  circusBeforeAll(hook);
  circusAfterAll(hook);
  circusDescribe('nested', () => {
    circusTest.todo('later');
  });

  const {testResults} = await run();

  expect(hook).not.toHaveBeenCalled();
  expect(testResults).toMatchObject([{status: 'todo'}]);
});

test('expect state exposes the same test entry across retries', async () => {
  const observedNames: Array<string | undefined> = [];
  const observedIdentities: Array<object | undefined> = [];
  let attempts = 0;

  circusTest('retried test', () => {
    attempts++;
    const expectState = jestExpect.getState();
    observedNames.push(expectState.currentConcurrentTestName?.());
    observedIdentities.push(expectState.currentTestIdentity?.());
    if (attempts === 1) {
      throw new Error('retry');
    }
  });

  const testEntry = getState().rootDescribeBlock
    .children[0] as Circus.TestEntry;
  const result = await run();

  expect(result.testResults).toHaveLength(1);
  expect(result.testResults[0].status).toBe('done');
  expect(attempts).toBe(2);
  expect(observedNames).toEqual(['retried test', 'retried test']);
  expect(observedIdentities).toEqual([testEntry, testEntry]);
  expect(jestExpect.getState().currentConcurrentTestName?.()).toBeUndefined();
  expect(jestExpect.getState().currentTestIdentity?.()).toBeUndefined();
});

test('expect state exposes test identities to tests and each hooks', async () => {
  const observed: Array<[string, object | undefined]> = [];
  const recordIdentity = (name: string) => {
    observed.push([name, jestExpect.getState().currentTestIdentity?.()]);
  };

  circusDescribe('suite', () => {
    circusBeforeAll(() => {
      recordIdentity('beforeAll');
    });
    circusBeforeEach(() => {
      recordIdentity('beforeEach');
    });
    circusTest('test', () => {
      recordIdentity('test');
    });
    circusAfterEach(() => {
      recordIdentity('afterEach');
    });
    circusAfterAll(() => {
      recordIdentity('afterAll');
    });
  });

  const describeBlock = getState().rootDescribeBlock
    .children[0] as Circus.DescribeBlock;
  const testEntry = describeBlock.children.find(
    child => child.type === 'test',
  ) as Circus.TestEntry;

  await run();

  expect(observed).toEqual([
    ['beforeAll', undefined],
    ['beforeEach', testEntry],
    ['test', testEntry],
    ['afterEach', testEntry],
    ['afterAll', undefined],
  ]);
  expect(jestExpect.getState().currentTestIdentity?.()).toBeUndefined();
});
