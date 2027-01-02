/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {stripVTControlCharacters} from 'node:util';
import {jestExpect} from '@jest/expect';
import type {Circus, Global} from '@jest/types';
import {
  afterAll as circusAfterAll,
  afterEach as circusAfterEach,
  beforeAll as circusBeforeAll,
  beforeEach as circusBeforeEach,
  describe as circusDescribe,
  test as circusTest,
  getState,
  resetState,
  run,
} from '../';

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

const defineHooks = (name: string, calls: Array<string>, fails = false) => {
  circusBeforeAll(() => {
    calls.push(`${name} beforeAll 1`);
    if (fails) {
      throw new Error(`${name} failed`);
    }
  });
  circusBeforeAll(() => {
    calls.push(`${name} beforeAll 2`);
  });
  circusBeforeEach(() => {
    calls.push(`${name} beforeEach`);
  });
  circusAfterEach(() => {
    calls.push(`${name} afterEach`);
  });
  circusAfterAll(() => {
    calls.push(`${name} afterAll`);
  });
};

const getErrors = (result: Circus.RunResult) =>
  Object.fromEntries(
    result.testResults.map(({errors, testPath}) => [
      testPath.at(-1),
      errors.map(error => stripVTControlCharacters(error).split('\n', 1)[0]),
    ]),
  );

test('a failed `beforeAll` skips the rest of the setup, but not its own cleanup', async () => {
  const calls: Array<string> = [];

  const result = await runIsolated(() => {
    circusDescribe('outer', () => {
      defineHooks('outer', calls, true);
      circusTest('first', () => {
        calls.push('first');
      });
      circusDescribe('inner', () => {
        defineHooks('inner', calls);
        circusTest('second', () => {
          calls.push('second');
        });
      });
    });
  });

  expect(calls).toEqual(['outer beforeAll 1', 'outer afterAll']);
  expect(getErrors(result)).toEqual({
    first: ['Error: outer failed'],
    second: ['Error: outer failed'],
  });
  expect(result.unhandledErrors).toEqual([]);
});

test('a `beforeAll` with too few assertions skips the rest of the setup', async () => {
  const calls: Array<string> = [];

  const result = await runIsolated(() => {
    circusBeforeAll(() => {
      jestExpect.assertions(1);
    });
    defineHooks('next', calls);
    circusTest('first', () => {
      calls.push('first');
    });
  });

  expect(calls).toEqual(['next afterAll']);
  expect(getErrors(result)).toEqual({
    first: ['Error: expect.assertions(1)'],
  });
});

test('a failed `beforeAll` does not affect the enclosing block or its other blocks', async () => {
  const calls: Array<string> = [];

  const result = await runIsolated(() => {
    circusDescribe('outer', () => {
      defineHooks('outer', calls);
      circusDescribe('fails', () => {
        defineHooks('fails', calls, true);
        circusTest('first', () => {
          calls.push('first');
        });
      });
      circusDescribe('passes', () => {
        defineHooks('passes', calls);
        circusTest('second', () => {
          calls.push('second');
        });
      });
    });
  });

  expect(calls).toEqual([
    'outer beforeAll 1',
    'outer beforeAll 2',
    'fails beforeAll 1',
    'fails afterAll',
    'passes beforeAll 1',
    'passes beforeAll 2',
    'outer beforeEach',
    'passes beforeEach',
    'second',
    'passes afterEach',
    'outer afterEach',
    'passes afterAll',
    'outer afterAll',
  ]);
  expect(getErrors(result)).toEqual({
    first: ['Error: fails failed'],
    second: [],
  });
});

test('a failed `beforeEach` still runs the `afterEach` hooks', async () => {
  const calls: Array<string> = [];

  await runIsolated(() => {
    circusBeforeEach(() => {
      throw new Error('failed');
    });
    circusAfterEach(() => {
      calls.push('afterEach');
    });
    circusTest('test', () => {
      calls.push('test');
    });
  });

  expect(calls).toEqual(['afterEach']);
});

test('each describe retry starts with a new setup', async () => {
  const calls: Array<string> = [];
  let attempt = 0;

  const result = await runIsolated(() => {
    circusDescribe('retried', () => {
      getState().describeRetryOptions.set(getState().currentDescribeBlock, {
        numRetries: 1,
      });
      circusBeforeAll(() => {
        attempt++;
        calls.push(`beforeAll ${attempt}`);
        if (attempt === 1) {
          throw new Error('failed');
        }
      });
      circusDescribe('inner', () => {
        circusBeforeAll(() => {
          calls.push('inner beforeAll');
        });
        circusTest('test', () => {
          calls.push('test');
        });
      });
    });
  });

  expect(calls).toEqual([
    'beforeAll 1',
    'beforeAll 2',
    'inner beforeAll',
    'test',
  ]);
  expect(getErrors(result)).toEqual({test: []});
});

test('a describe retry sets up what its `afterAll` hooks clean up', async () => {
  const calls: Array<string> = [];
  let attempt = 0;
  let server: {close: () => void} | undefined;

  const result = await runIsolated(() => {
    circusDescribe('retried', () => {
      getState().describeRetryOptions.set(getState().currentDescribeBlock, {
        numRetries: 1,
      });
      circusBeforeAll(() => {
        attempt++;
        if (attempt === 1) {
          throw new Error('failed');
        }
      });
      circusBeforeAll(() => {
        calls.push(`start ${attempt}`);
        server = {close: () => calls.push(`close ${attempt}`)};
      });
      circusAfterAll(() => {
        server!.close();
        server = undefined;
      });
      circusAfterEach(() => {
        calls.push(`afterEach ${attempt}`);
      });
      circusDescribe('inner', () => {
        defineHooks('inner', calls);
        circusTest('test', () => {
          calls.push(`test ${attempt}`);
        });
      });
    });
  });

  expect(calls).toEqual([
    'start 1',
    'close 1',
    'start 2',
    'inner beforeAll 1',
    'inner beforeAll 2',
    'inner beforeEach',
    'test 2',
    'inner afterEach',
    'afterEach 2',
    'inner afterAll',
    'close 2',
  ]);
  expect(getErrors(result)).toEqual({test: []});
  expect(result.unhandledErrors).toEqual([]);
});

test('a block inside a describe retry sets up what its `afterAll` hooks clean up', async () => {
  const calls: Array<string> = [];
  let attempt = 0;
  let server: {close: () => void} | undefined;

  const result = await runIsolated(() => {
    circusDescribe('retried', () => {
      getState().describeRetryOptions.set(getState().currentDescribeBlock, {
        numRetries: 1,
      });
      circusDescribe('inner', () => {
        circusBeforeAll(() => {
          attempt++;
          if (attempt === 1) {
            throw new Error('failed');
          }
        });
        circusBeforeAll(() => {
          calls.push(`start ${attempt}`);
          server = {close: () => calls.push(`close ${attempt}`)};
        });
        circusAfterAll(() => {
          server!.close();
          server = undefined;
        });
        circusAfterEach(() => {
          calls.push(`afterEach ${attempt}`);
        });
        circusTest('test', () => {
          calls.push(`test ${attempt}`);
        });
      });
    });
  });

  expect(calls).toEqual([
    'start 1',
    'close 1',
    'start 2',
    'test 2',
    'afterEach 2',
    'close 2',
  ]);
  expect(getErrors(result)).toEqual({test: []});
  expect(result.unhandledErrors).toEqual([]);
});

test('skips the hooks of concurrent tests after a failed `beforeAll` hook', async () => {
  const calls: Array<string> = [];
  const {concurrent} = circusTest as Global.ItConcurrent;

  const result = await runIsolated(() => {
    defineHooks('root', calls, true);
    concurrent('one', async () => {
      calls.push('one');
    });
    concurrent('two', async () => {
      calls.push('two');
    });
  });

  expect(calls).toEqual(['root beforeAll 1', 'root afterAll']);
  expect(result.testResults).toHaveLength(2);
  for (const {errors} of result.testResults) {
    expect(errors).toEqual([expect.stringContaining('root failed')]);
  }
});
