/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {setFlagsFromString} from 'node:v8';
import {runInNewContext} from 'node:vm';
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
import {setStackFormatter} from '../definitionStacks';
import run from '../run';
import {
  addEventHandler,
  getState,
  removeEventHandler,
  resetState,
} from '../state';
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
    circusTest('selected but skipped', () => {});
  });

  const {testResults} = await run();

  expect(testResults).toMatchObject([
    {errorsDetailed: [error], status: 'done'},
    {errorsDetailed: [], status: 'skip'},
    {errorsDetailed: [], status: 'skip'},
    {errorsDetailed: [], status: 'todo'},
    {errorsDetailed: [], status: 'skip'},
    {errorsDetailed: [error], status: 'done'},
    {errorsDetailed: [], status: 'skip'},
  ]);
});

test('runs the hooks of a skipped block around a nested focused suite', async () => {
  const calls: Array<string> = [];
  circusDescribe.skip('outer', () => {
    circusBeforeAll(() => {
      calls.push('beforeAll');
    });
    circusAfterAll(() => {
      calls.push('afterAll');
    });
    circusDescribe.only('inner', () => {
      circusTest('focused', () => {
        calls.push('test');
      });
    });
  });

  await run();

  expect(calls).toEqual(['beforeAll', 'test', 'afterAll']);
});

test('runs beforeEach and afterEach only around test.only in a skipped block', async () => {
  const calls: Array<string> = [];
  circusDescribe.skip('outer', () => {
    circusBeforeEach(() => {
      calls.push('beforeEach');
    });
    circusAfterEach(() => {
      calls.push('afterEach');
    });
    circusTest('skipped', () => {
      calls.push('skipped');
    });
    circusTest.only('focused', () => {
      calls.push('focused');
    });
  });

  await run();

  expect(calls).toEqual(['beforeEach', 'focused', 'afterEach']);
});

test('skips suite hooks when a name filter excludes the focused test', async () => {
  getState().testNamePattern = /other/;
  const hook = jest.fn<() => void>();
  circusDescribe.skip('skipped', () => {
    circusBeforeAll(hook);
    circusAfterAll(hook);
    circusTest.only('filtered', () => {});
  });
  circusTest('other', () => {});

  const {testResults} = await run();

  expect(hook).not.toHaveBeenCalled();
  expect(testResults).toMatchObject([{status: 'skip'}, {status: 'skip'}]);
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

// An optimization job of V8 keeps what its function closes over alive until the
// job is done, so one garbage collection is not always enough.
async function collectGarbage(references: Array<WeakRef<object>>) {
  const isGarbageCollectorHidden = globalThis.gc == null;
  setFlagsFromString('--expose-gc');
  const runGarbageCollector: () => void = runInNewContext('gc');
  if (isGarbageCollectorHidden) {
    setFlagsFromString('--no-expose-gc');
  }

  for (let attempt = 0; attempt < 10; attempt++) {
    // A `WeakRef` keeps its target alive until the current job ends.
    await new Promise(resolve => setTimeout(resolve, 10));
    runGarbageCollector();
    if (references.every(reference => reference.deref() === undefined)) {
      return;
    }
  }
}

test('releases what a describe block closes over when the block finishes', async () => {
  const fixtures: Array<WeakRef<object>> = [];
  let retainedFixtures: Array<object | undefined> = [];

  circusDescribe('outer', () => {
    circusDescribe('uses a fixture', () => {
      let fixture: object;
      circusBeforeAll(() => {
        fixture = {};
        fixtures.push(new WeakRef(fixture));
      });
      circusTest('test', () => {
        expect(fixture).toBeDefined();
      });
    });
    circusTest('later test', async () => {
      await collectGarbage(fixtures);
      retainedFixtures = fixtures.map(fixture => fixture.deref());
    });
  });

  const result = await run();

  expect(result.testResults.flatMap(({errors}) => errors)).toEqual([]);
  expect(retainedFixtures).toEqual([undefined]);
});

test('releases what tests and hooks in a nested describe use', async () => {
  let fixtureReference!: WeakRef<object>;
  let retainedFixture: object | undefined;

  circusDescribe('uses a fixture', () => {
    let fixture: object;
    circusBeforeAll(() => {
      fixture = {};
      fixtureReference = new WeakRef(fixture);
    });
    circusDescribe('nested', () => {
      circusBeforeEach(() => {
        expect(fixture).toBeDefined();
      });
      circusTest('test', () => {
        expect(fixture).toBeDefined();
      });
    });
  });
  circusTest('later test', async () => {
    await collectGarbage([fixtureReference]);
    retainedFixture = fixtureReference.deref();
  });

  const result = await run();

  expect(result.testResults.flatMap(({errors}) => errors)).toEqual([]);
  expect(retainedFixture).toBeUndefined();
});

test('ignores a stack formatter from a test that throws', async () => {
  const originalFormatter = Object.getOwnPropertyDescriptor(
    Error,
    'prepareStackTrace',
  );
  circusDescribe('describe', () => {
    circusDescribe('nested', () => {
      circusTest('test', () => {
        Error.prepareStackTrace = () => {
          throw new Error('formatter');
        };
      });
    });
  });

  let result: Circus.RunResult;
  try {
    result = await run();
  } finally {
    if (originalFormatter) {
      Object.defineProperty(Error, 'prepareStackTrace', originalFormatter);
    } else {
      Reflect.deleteProperty(Error, 'prepareStackTrace');
    }
  }

  expect(result.testResults).toEqual([
    expect.objectContaining({errors: [], status: 'done'}),
  ]);
});

test('shortens the stacks of nested tests and hooks that no failure uses', async () => {
  const pass = () => {};
  const fail = () => {
    throw new Error('failure');
  };
  const defineNested = (
    name: string,
    testFn: () => void,
    hookFn: () => void,
  ) => {
    circusDescribe(name, () => {
      circusDescribe('nested', () => {
        circusAfterAll(hookFn);
        circusTest('test', testFn);
      });
    });
  };
  defineNested('passes', pass, pass);
  defineNested('test fails', fail, pass);
  defineNested('hook fails', pass, fail);

  setStackFormatter((error, frames) =>
    [error.name, ...frames.map(frame => frame.getFileName())].join('\n'),
  );
  try {
    await run();
  } finally {
    setStackFormatter(undefined);
  }

  const countFrames = (error: Error) => error.stack!.split('\n').length - 1;
  const [passed, failedTest, failedHook] =
    getState().rootDescribeBlock.children.map(child => {
      const nested = (child as Circus.DescribeBlock)
        .children[0] as Circus.DescribeBlock;
      const nestedTest = nested.children[0] as Circus.TestEntry;
      return {
        hook: countFrames(nested.hooks[0].asyncError),
        test: countFrames(nestedTest.asyncError),
      };
    });
  expect(passed).toEqual({hook: 10, test: 10});
  expect(failedTest.test).toBeGreaterThan(10);
  expect(failedTest.hook).toBeGreaterThan(10);
  expect(failedHook.hook).toBeGreaterThan(10);
});

test('event handlers get test and hook functions until the describe block finishes', async () => {
  const testFn = () => {};
  const hookFn = () => {};
  circusDescribe('describe', () => {
    circusBeforeAll(hookFn);
    circusTest('test', testFn);
  });
  const describeBlock = getState().rootDescribeBlock
    .children[0] as Circus.DescribeBlock;
  const testEntry = describeBlock.children[0] as Circus.TestEntry;
  const [hook] = describeBlock.hooks;

  const functionsByEvent: Record<string, Array<unknown>> = {};
  const handler: Circus.EventHandler = ({name}) => {
    if (name === 'test_start' || name === 'run_finish') {
      functionsByEvent[name] = [testEntry.fn, hook.fn];
    }
  };
  addEventHandler(handler);
  try {
    await run();
  } finally {
    removeEventHandler(handler);
  }

  expect(functionsByEvent).toEqual({
    run_finish: [undefined, undefined],
    test_start: [testFn, hookFn],
  });
});
