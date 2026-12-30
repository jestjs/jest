/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {afterEach, beforeEach, expect, test} from '@jest/globals';
import {jestExpect} from '@jest/expect';
import type {TestCaseResult, TestFileEvent} from '@jest/test-result';
import type {Circus, Global} from '@jest/types';
import {
  addEventHandler,
  beforeAll as circusBeforeAll,
  describe as circusDescribe,
  test as circusTest,
  getState,
  removeEventHandler,
  resetState,
  run,
} from '../index';
import testCaseReportHandler from '../testCaseReportHandler';
import {RETRY_TIMES} from '../types';

type RecordedCaseResult = Pick<
  TestCaseResult,
  'fullName' | 'invocations' | 'status' | 'willRetry'
>;

let originalRetryTimes: unknown;

beforeEach(() => {
  originalRetryTimes = (globalThis as Global.Global)[RETRY_TIMES];
  Reflect.deleteProperty(globalThis, RETRY_TIMES);
});

afterEach(() => {
  if (originalRetryTimes === undefined) {
    Reflect.deleteProperty(globalThis, RETRY_TIMES);
  } else {
    (globalThis as Global.Global)[RETRY_TIMES] = originalRetryTimes;
  }
});

const runWithReporter = async (
  defineTests: () => void,
): Promise<Array<RecordedCaseResult>> => {
  const expectState = {...jestExpect.getState()};
  const recorded: Array<RecordedCaseResult> = [];
  const sendMessageToJest: TestFileEvent = (eventName, args) => {
    if (eventName !== 'test-case-result') {
      return;
    }
    const [, result] = args as [string, TestCaseResult];
    recorded.push({
      fullName: result.fullName,
      invocations: result.invocations,
      status: result.status,
      willRetry: result.willRetry,
    });
  };
  const handler = testCaseReportHandler(
    '/suite.test.js',
    sendMessageToJest,
    error => error.message,
  );

  resetState();
  addEventHandler(handler);

  try {
    defineTests();
    await run();
    return recorded;
  } finally {
    removeEventHandler(handler);
    resetState();
    jestExpect.setState(expectState);
  }
};

const getDescribeBlock = (name: string): Circus.DescribeBlock => {
  const block = getState().rootDescribeBlock.children.find(
    child => child.type === 'describeBlock' && child.name === name,
  );
  expect(block).toBeDefined();
  return block as Circus.DescribeBlock;
};

test('marks per-test retry attempts with willRetry until passing or exhausted', async () => {
  let flakyAttempts = 0;

  const recorded = await runWithReporter(() => {
    (globalThis as Global.Global)[RETRY_TIMES] = 2;

    circusTest('flaky then passes', () => {
      flakyAttempts += 1;
      if (flakyAttempts < 2) {
        throw new Error('temporary failure');
      }
    });

    circusTest('always fails', () => {
      throw new Error('permanent failure');
    });

    circusTest.todo('todo test');
  });

  expect(recorded).toEqual([
    {
      fullName: 'flaky then passes',
      invocations: 1,
      status: 'failed',
      willRetry: true,
    },
    {
      fullName: 'always fails',
      invocations: 1,
      status: 'failed',
      willRetry: true,
    },
    {
      fullName: 'todo test',
      invocations: 1,
      status: 'todo',
      willRetry: false,
    },
    {
      fullName: 'flaky then passes',
      invocations: 2,
      status: 'passed',
      willRetry: false,
    },
    {
      fullName: 'always fails',
      invocations: 2,
      status: 'failed',
      willRetry: true,
    },
    {
      fullName: 'always fails',
      invocations: 3,
      status: 'failed',
      willRetry: false,
    },
  ]);
});

test('sets willRetry to false when beforeAll fails under per-test retries', async () => {
  const recorded = await runWithReporter(() => {
    (globalThis as Global.Global)[RETRY_TIMES] = 2;

    circusBeforeAll(() => {
      throw new Error('setup failed');
    });

    circusTest('never retried', () => {});
  });

  expect(recorded).toEqual([
    {
      fullName: 'never retried',
      invocations: 1,
      status: 'failed',
      willRetry: false,
    },
  ]);
});

test('marks entireDescribe failures with willRetry including nested composition', async () => {
  let invocations = 0;

  const recorded = await runWithReporter(() => {
    circusDescribe('outer', () => {
      circusDescribe('inner', () => {
        circusTest('composed retry test', () => {
          invocations += 1;
          throw new Error(`fail ${invocations}`);
        });
      });
    });

    const outerBlock = getDescribeBlock('outer');
    const innerBlock = outerBlock.children[0] as Circus.DescribeBlock;
    getState().describeRetryOptions.set(outerBlock, {numRetries: 1});
    getState().describeRetryOptions.set(innerBlock, {numRetries: 1});
  });

  expect(recorded).toEqual([
    {
      fullName: 'outer inner composed retry test',
      invocations: 1,
      status: 'failed',
      willRetry: true,
    },
    {
      fullName: 'outer inner composed retry test',
      invocations: 2,
      status: 'failed',
      willRetry: true,
    },
    {
      fullName: 'outer inner composed retry test',
      invocations: 3,
      status: 'failed',
      willRetry: true,
    },
    {
      fullName: 'outer inner composed retry test',
      invocations: 4,
      status: 'failed',
      willRetry: false,
    },
  ]);
});

test('sets willRetry to false for non-retryable describe failures', async () => {
  const ancestorRecorded = await runWithReporter(() => {
    circusBeforeAll(() => {
      throw new Error('ancestor setup failed');
    });
    circusDescribe('retried child', () => {
      circusTest('inherits ancestor error', () => {});
    });

    getState().describeRetryOptions.set(getDescribeBlock('retried child'), {
      numRetries: 1,
    });
  });

  expect(ancestorRecorded).toEqual([
    {
      fullName: 'retried child inherits ancestor error',
      invocations: 1,
      status: 'failed',
      willRetry: false,
    },
  ]);

  const processErrorRecorded = await runWithReporter(() => {
    circusDescribe('non-retryable describe', () => {
      circusTest('fails after process error', () => {
        getState().processErrorGeneration += 1;
        throw new Error('test failure');
      });
    });

    getState().describeRetryOptions.set(
      getDescribeBlock('non-retryable describe'),
      {numRetries: 1},
    );
  });

  expect(processErrorRecorded).toEqual([
    {
      fullName: 'non-retryable describe fails after process error',
      invocations: 1,
      status: 'failed',
      willRetry: false,
    },
  ]);
});
