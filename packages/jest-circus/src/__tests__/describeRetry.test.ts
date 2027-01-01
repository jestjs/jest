/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {jestExpect} from '@jest/expect';
import type {Circus} from '@jest/types';
import {
  addEventHandler,
  afterAll as circusAfterAll,
  beforeAll as circusBeforeAll,
  describe as circusDescribe,
  test as circusTest,
  getState,
  removeEventHandler,
  resetState,
  run,
} from '../';

const getDescribeBlock = (name: string): Circus.DescribeBlock => {
  const block = getState().rootDescribeBlock.children.find(
    child => child.type === 'describeBlock' && child.name === name,
  );

  expect(block).toBeDefined();
  return block as Circus.DescribeBlock;
};

const runIsolated = async (
  defineTests: () => void,
): Promise<Circus.RunResult> => {
  const expectState = {...jestExpect.getState()};
  resetState();

  try {
    defineTests();
    return await run();
  } finally {
    resetState();
    jestExpect.setState(expectState);
  }
};

test('retries the complete describe lifecycle and keeps retry reasons', async () => {
  const calls: Array<string> = [];
  let attempt = 0;

  const result = await runIsolated(() => {
    circusDescribe('retrying describe', () => {
      circusBeforeAll(() => {
        attempt++;
        calls.push(`beforeAll ${attempt}`);
      });
      circusAfterAll(() => {
        calls.push(`afterAll ${attempt}`);
      });
      circusTest('flaky', () => {
        calls.push(`flaky ${attempt}`);
        if (attempt === 1) {
          throw new Error('retry me');
        }
      });
      circusTest('later', () => {
        calls.push(`later ${attempt}`);
      });
    });

    getState().describeRetryOptions.set(getDescribeBlock('retrying describe'), {
      logErrorsBeforeRetry: true,
      numRetries: 1,
      waitBeforeRetry: 1,
    });
  });

  expect(calls).toEqual([
    'beforeAll 1',
    'flaky 1',
    'later 1',
    'afterAll 1',
    'beforeAll 2',
    'flaky 2',
    'later 2',
    'afterAll 2',
  ]);
  expect(result.testResults).toHaveLength(2);
  expect(result.testResults[0].errors).toEqual([]);
  expect(result.testResults[0].retryReasons[0]).toContain('retry me');
  expect(result.testResults.map(testResult => testResult.invocations)).toEqual([
    2, 2,
  ]);
});

describe('failed attempts', () => {
  const failOn = (...attempts: Array<number>) => {
    let attempt = 0;
    return () => {
      attempt++;
      if (attempts.includes(attempt)) {
        throw new Error(`failed attempt ${attempt}`);
      }
    };
  };

  const runWithRetries = async (
    retries: Record<string, number>,
    defineTests: () => void,
  ) => {
    const setRetries = (block: Circus.DescribeBlock) => {
      if (block.name in retries) {
        getState().describeRetryOptions.set(block, {
          numRetries: retries[block.name],
        });
      }
      for (const child of block.children) {
        if (child.type === 'describeBlock') setRetries(child);
      }
    };
    const {retriedSetups, testResults} = await runIsolated(() => {
      defineTests();
      setRetries(getState().rootDescribeBlock);
    });
    return {
      retriedSetups,
      tests: Object.fromEntries(
        testResults.map(({failedAttempts, testPath}) => [
          testPath.at(-1),
          failedAttempts,
        ]),
      ),
    };
  };

  test('counts a failed beforeAll once, for its own block', async () => {
    const result = await runWithRetries({outer: 1}, () => {
      circusDescribe('outer', () => {
        circusTest('a', () => {});
        circusDescribe('inner', () => {
          circusBeforeAll(failOn(1));
          circusTest('b', () => {});
          circusTest('c', () => {});
        });
      });
    });

    expect(result).toEqual({
      retriedSetups: [
        {failedAttempts: 1, status: 'passed', titles: ['outer', 'inner']},
      ],
      tests: {a: 0, b: 0, c: 0},
    });
  });

  test('counts a failed test for the test after a failed beforeAll', async () => {
    const result = await runWithRetries({block: 2}, () => {
      circusDescribe('block', () => {
        circusBeforeAll(failOn(1));
        circusTest('a', failOn(1));
        circusTest('b', () => {});
      });
    });

    expect(result).toEqual({
      retriedSetups: [{failedAttempts: 1, status: 'passed', titles: ['block']}],
      tests: {a: 1, b: 0},
    });
  });

  test('counts a nested beforeAll only in the attempts that run it', async () => {
    const result = await runWithRetries({outer: 2}, () => {
      circusDescribe('outer', () => {
        circusBeforeAll(failOn(1));
        circusDescribe('inner', () => {
          // Runs for the first time in the second attempt of the outer block.
          circusBeforeAll(failOn(1));
          circusTest('a', () => {});
        });
      });
    });

    expect(result).toEqual({
      retriedSetups: [
        {failedAttempts: 1, status: 'passed', titles: ['outer']},
        {failedAttempts: 1, status: 'passed', titles: ['outer', 'inner']},
      ],
      tests: {a: 0},
    });
  });

  test('counts every attempt of nested retries once', async () => {
    const result = await runWithRetries({inner: 1, outer: 1}, () => {
      circusDescribe('outer', () => {
        circusTest('a', () => {});
        circusDescribe('inner', () => {
          circusBeforeAll(failOn(1, 2, 3));
          circusTest('b', () => {});
        });
      });
    });

    expect(result).toEqual({
      retriedSetups: [
        {failedAttempts: 3, status: 'passed', titles: ['outer', 'inner']},
      ],
      tests: {a: 0, b: 0},
    });
  });

  test('counts a failed outer beforeAll once if a block inside it retries', async () => {
    const result = await runWithRetries({inner: 2, outer: 1}, () => {
      circusDescribe('outer', () => {
        circusBeforeAll(failOn(1));
        circusDescribe('inner', () => {
          circusBeforeAll(() => {});
          circusTest('a', () => {});
        });
      });
    });

    expect(result).toEqual({
      retriedSetups: [{failedAttempts: 1, status: 'passed', titles: ['outer']}],
      tests: {a: 0},
    });
  });

  test('has the status of the last beforeAll, not of the tests', async () => {
    const result = await runWithRetries({setup: 1, test: 1}, () => {
      circusDescribe('setup', () => {
        circusBeforeAll(failOn(1, 2));
        circusTest('a', () => {});
      });
      circusDescribe('test', () => {
        circusBeforeAll(failOn(1));
        circusTest('b', failOn(1));
      });
    });

    expect(result).toEqual({
      retriedSetups: [
        {failedAttempts: 1, status: 'failed', titles: ['setup']},
        {failedAttempts: 1, status: 'passed', titles: ['test']},
      ],
      tests: {a: 0, b: 0},
    });
  });

  test('has a failed status if a beforeAll passed only in an earlier attempt', async () => {
    const result = await runWithRetries({block: 2}, () => {
      circusDescribe('block', () => {
        circusBeforeAll(failOn(1, 3));
        circusTest('a', failOn(1));
      });
    });

    expect(result).toEqual({
      retriedSetups: [{failedAttempts: 1, status: 'failed', titles: ['block']}],
      tests: {a: 1},
    });
  });

  test('has a failed status if an outer beforeAll failed in the last attempt', async () => {
    const result = await runWithRetries({outer: 1}, () => {
      circusDescribe('outer', () => {
        circusBeforeAll(failOn(2));
        circusDescribe('inner', () => {
          circusBeforeAll(failOn(1));
          circusTest('a', () => {});
        });
      });
    });

    expect(result).toEqual({
      retriedSetups: [
        {failedAttempts: 1, status: 'failed', titles: ['outer', 'inner']},
      ],
      tests: {a: 0},
    });
  });
});

test('dispatches describe_retry before the next describe attempt', async () => {
  const events: Array<string> = [];
  const handler: Circus.EventHandler = event => {
    if (
      (event.name === 'run_describe_start' ||
        event.name === 'describe_retry') &&
      event.describeBlock.name === 'retrying describe'
    ) {
      events.push(event.name);
    }
  };
  addEventHandler(handler);

  try {
    let attempt = 0;
    await runIsolated(() => {
      circusDescribe('retrying describe', () => {
        circusBeforeAll(() => {
          attempt++;
        });
        circusTest('flaky', () => {
          expect(attempt).toBe(2);
        });
      });

      getState().describeRetryOptions.set(
        getDescribeBlock('retrying describe'),
        {numRetries: 1},
      );
    });
  } finally {
    removeEventHandler(handler);
  }

  expect(events).toEqual([
    'run_describe_start',
    'describe_retry',
    'run_describe_start',
  ]);
});

test('does not retry errors that existed before entering the describe', async () => {
  let attempts = 0;

  const result = await runIsolated(() => {
    circusBeforeAll(() => {
      throw new Error('ancestor setup failed');
    });
    circusDescribe('inner describe', () => {
      circusTest('test', () => {
        attempts++;
      });
    });

    getState().describeRetryOptions.set(getDescribeBlock('inner describe'), {
      numRetries: 1,
    });
  });

  expect(attempts).toBe(0);
  expect(result.testResults[0].errors[0]).toContain('ancestor setup failed');
  expect(result.testResults[0].invocations).toBe(1);
});

test('does not retry a test failure after a process-level error', async () => {
  let attempts = 0;
  let testEntry!: Circus.TestEntry;

  const result = await runIsolated(() => {
    circusDescribe('non-retryable describe', () => {
      circusTest('test', () => {
        attempts++;
        getState().processErrorGeneration++;
        testEntry.errors.push(new Error('process failed'));
        throw new Error('test failed');
      });
      testEntry = getState().currentDescribeBlock
        .children[0] as Circus.TestEntry;
    });

    getState().describeRetryOptions.set(
      getDescribeBlock('non-retryable describe'),
      {numRetries: 1},
    );
  });

  expect(attempts).toBe(1);
  expect(result.testResults[0].errors[0]).toContain('process failed');
  expect(result.testResults[0].errors[1]).toContain('test failed');
  expect(result.testResults[0].invocations).toBe(1);
});

test('clears snapshot identities only for the retried subtree', async () => {
  const clear = jest.fn();
  let attempt = 0;
  let nestedTest!: Circus.TestEntry;
  let targetBlock!: Circus.DescribeBlock;
  let targetTest!: Circus.TestEntry;

  const result = await runIsolated(() => {
    jestExpect.setState({snapshotState: {clear} as never});
    circusDescribe('sibling', () => {
      circusTest('sibling test', () => {});
    });
    circusDescribe('retrying describe', () => {
      circusBeforeAll(() => {
        attempt++;
      });
      circusTest('target test', () => {
        expect(attempt).toBe(2);
      });
      circusDescribe('nested', () => {
        circusTest('nested test', () => {});
      });
    });

    targetBlock = getDescribeBlock('retrying describe');
    targetTest = targetBlock.children.find(
      child => child.type === 'test',
    ) as Circus.TestEntry;
    const nestedBlock = targetBlock.children.find(
      child => child.type === 'describeBlock',
    ) as Circus.DescribeBlock;
    nestedTest = nestedBlock.children[0] as Circus.TestEntry;
    getState().describeRetryOptions.set(targetBlock, {numRetries: 1});
  });

  expect(
    result.testResults.every(testResult => testResult.errors.length === 0),
  ).toBe(true);
  expect(clear.mock.calls).toEqual([[targetTest], [nestedTest]]);
});

test('calls nested hooks and tests again on every attempt', async () => {
  const calls: Array<string> = [];

  const result = await runIsolated(() => {
    circusDescribe('retrying describe', () => {
      circusDescribe('nested', () => {
        circusBeforeAll(() => {
          calls.push('nested beforeAll');
        });
        circusTest('nested test', () => {
          calls.push('nested test');
        });
      });
      circusTest('flaky', () => {
        calls.push('flaky');
        if (calls.length === 3) {
          throw new Error('retry me');
        }
      });
    });

    getState().describeRetryOptions.set(getDescribeBlock('retrying describe'), {
      numRetries: 1,
    });
  });

  expect(result.testResults.flatMap(({errors}) => errors)).toEqual([]);
  expect(calls).toEqual([
    'nested beforeAll',
    'nested test',
    'flaky',
    'nested beforeAll',
    'nested test',
    'flaky',
  ]);
});

test('releases nested functions when the retried describe finishes', async () => {
  let nestedTest!: Circus.TestEntry;
  let nestedHook!: Circus.Hook;
  let functionsAfterRetries: Array<unknown> = [];

  const result = await runIsolated(() => {
    circusDescribe('retrying describe', () => {
      circusDescribe('nested', () => {
        circusBeforeAll(() => {});
        circusTest('nested test', () => {});
      });
    });
    circusTest('later test', () => {
      functionsAfterRetries = [nestedTest.fn, nestedHook.fn];
    });

    const retriedBlock = getDescribeBlock('retrying describe');
    const nestedBlock = retriedBlock.children[0] as Circus.DescribeBlock;
    nestedTest = nestedBlock.children[0] as Circus.TestEntry;
    nestedHook = nestedBlock.hooks[0];
    getState().describeRetryOptions.set(retriedBlock, {numRetries: 1});
  });

  expect(result.testResults.flatMap(({errors}) => errors)).toEqual([]);
  expect(functionsAfterRetries).toEqual([undefined, undefined]);
});

test('shuffles each describe once at its existing lifecycle point', async () => {
  let attempt = 0;
  const attemptOrders: Array<Array<string>> = [];
  const ordersAtDescribeStart: Array<Array<string>> = [];
  const handler: Circus.EventHandler = event => {
    if (
      event.name === 'run_describe_start' &&
      event.describeBlock.name === 'randomized'
    ) {
      ordersAtDescribeStart.push(
        event.describeBlock.children.map(child => child.name),
      );
    }
  };
  addEventHandler(handler);

  try {
    await runIsolated(() => {
      const state = getState();
      state.randomize = true;
      state.seed = 3;

      circusDescribe('randomized', () => {
        circusBeforeAll(() => {
          attempt++;
          attemptOrders.push([]);
        });
        circusTest('one', () => {
          attemptOrders[attempt - 1].push('one');
        });
        circusTest('two', () => {
          attemptOrders[attempt - 1].push('two');
        });
        circusTest('flaky', () => {
          attemptOrders[attempt - 1].push('flaky');
          expect(attempt).toBe(2);
        });
      });

      getState().describeRetryOptions.set(getDescribeBlock('randomized'), {
        numRetries: 1,
      });
    });
  } finally {
    removeEventHandler(handler);
  }

  expect(ordersAtDescribeStart[0]).toEqual(['one', 'two', 'flaky']);
  expect(attemptOrders[0]).toEqual(attemptOrders[1]);
  expect(ordersAtDescribeStart[1]).toEqual(attemptOrders[0]);
});
