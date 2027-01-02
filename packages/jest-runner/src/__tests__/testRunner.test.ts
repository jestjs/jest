/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 */

import {setImmediate} from 'node:timers/promises';
import {
  type TestContext,
  type TestResult,
  createEmptyTestResult,
} from '@jest/test-result';
import {makeGlobalConfig, makeProjectConfig} from '@jest/test-utils';
import {TestWatcher} from 'jest-watcher';
import {Worker} from 'jest-worker';
import TestRunner from '../index';
import runTest from '../runTest';

const mockWorkerFarm = {
  end: jest.fn(() => Promise.resolve({forceExited: false})),
  getStderr: jest.fn(),
  getStdout: jest.fn(),
  worker: jest
    .fn<typeof import('../testWorker').worker>()
    .mockResolvedValue(createEmptyTestResult()),
};

jest.mock('jest-worker', () => ({
  Worker: jest.fn(() => mockWorkerFarm),
}));

jest.mock('../testWorker', () => {});
jest.mock('../runTest', () => ({
  __esModule: true,
  default: jest.fn(async () => ({})),
}));

beforeEach(() => {
  jest.clearAllMocks();
});

test('injects the serializable module map into each worker in watch mode', async () => {
  const globalConfig = makeGlobalConfig({maxWorkers: 2, watch: true});
  const config = makeProjectConfig({rootDir: '/path/'});
  const runContext = {};
  const mockTestContext = {
    config,
    moduleMap: {toJSON: jest.fn()},
  } as unknown as TestContext;

  await new TestRunner(globalConfig, runContext).runTests(
    [
      {context: mockTestContext, path: './file.test.js'},
      {context: mockTestContext, path: './file2.test.js'},
    ],
    new TestWatcher({isWatchMode: globalConfig.watch}),
    {serial: false},
  );

  expect(mockWorkerFarm.worker).toHaveBeenCalledTimes(2);

  expect(mockWorkerFarm.worker).toHaveBeenNthCalledWith(1, {
    config,
    context: runContext,
    globalConfig,
    path: './file.test.js',
  });

  expect(mockWorkerFarm.worker).toHaveBeenNthCalledWith(2, {
    config,
    context: runContext,
    globalConfig,
    path: './file2.test.js',
  });
});

test.each([
  {expected: 1, maxWorkers: 8, testCount: 1},
  {expected: 2, maxWorkers: 8, testCount: 2},
  // Guards against using only the number of tests.
  {expected: 2, maxWorkers: 2, testCount: 3},
])(
  'starts $expected workers for $testCount tests with $maxWorkers `maxWorkers`',
  async ({expected, maxWorkers, testCount}) => {
    const globalConfig = makeGlobalConfig({maxWorkers});
    const context = {
      config: makeProjectConfig({rootDir: '/path/'}),
      moduleMap: {toJSON: jest.fn()},
    } as unknown as TestContext;

    await new TestRunner(globalConfig, {}).runTests(
      Array.from({length: testCount}, (_, index) => ({
        context,
        path: `./file${index}.test.js`,
      })),
      new TestWatcher({isWatchMode: false}),
      {serial: false},
    );

    expect(Worker).toHaveBeenLastCalledWith(
      expect.any(String),
      expect.objectContaining({numWorkers: expected}),
    );
  },
);

function setupBailRun({bail = 1, maxWorkers = 2, watch = false} = {}) {
  const globalConfig = makeGlobalConfig({bail, maxWorkers, watch});
  const context = {
    config: makeProjectConfig({rootDir: '/path/'}),
    moduleMap: {toJSON: jest.fn()},
  } as unknown as TestContext;
  const watcher = new TestWatcher({isWatchMode: watch});
  const runner = new TestRunner(globalConfig, {});
  const run = (...paths: Array<string>) =>
    runner.runTests(
      paths.map(path => ({context, path})),
      watcher,
      {serial: false},
    );
  return {run, runner, watcher};
}

test('does not start a queued test when the scheduler bails', async () => {
  const {run, runner, watcher} = setupBailRun();
  mockWorkerFarm.worker.mockResolvedValueOnce({
    ...createEmptyTestResult(),
    numFailingTests: 1,
  });
  const started: Array<string> = [];
  runner.on('test-file-start', async ([test]) => {
    started.push(test.path);
    if (test.path === 'second') {
      // The scheduler can bail while a start reporter is still running.
      await watcher.once('change');
    }
  });
  runner.on('test-file-success', async ([, result]) => {
    if (result.numFailingTests > 0) {
      await watcher.setState({interrupted: true});
    }
  });

  await run('first', 'second', 'queued');

  expect(started).toEqual(['first', 'second']);
  expect(mockWorkerFarm.worker).toHaveBeenCalledTimes(1);
  expect(mockWorkerFarm.end).toHaveBeenCalledTimes(1);
});

test('reuses the worker while a passing result is being reported with bail enabled', async () => {
  const {run, runner} = setupBailRun({maxWorkers: 1});
  const report = Promise.withResolvers<void>();
  runner.on('test-file-success', async ([test]) => {
    if (test.path === 'first') {
      await report.promise;
    }
  });

  const running = run('first', 'second');
  try {
    await setImmediate();
    expect(mockWorkerFarm.worker).toHaveBeenCalledTimes(2);
    expect(mockWorkerFarm.end).not.toHaveBeenCalled();
  } finally {
    report.resolve();
    await running;
  }
});

test('waits for worker shutdown before a bail interruption resolves', async () => {
  const {run, runner, watcher} = setupBailRun();
  const events: Array<string> = [];
  mockWorkerFarm.worker.mockResolvedValueOnce({
    ...createEmptyTestResult(),
    numFailingTests: 1,
  });
  mockWorkerFarm.end.mockImplementationOnce(async () => {
    await setImmediate();
    events.push('ended');
    return {forceExited: false};
  });
  let interruption: Promise<void> | undefined;
  runner.on('test-file-success', () => {
    interruption = watcher.setState({interrupted: true}).then(() => {
      events.push('interrupted');
    });
    return interruption;
  });

  await run('first');
  await interruption;
  expect(events).toEqual(['ended', 'interrupted']);
});

test.each([
  {interrupted: true, warnings: 0, watch: false},
  {interrupted: true, warnings: 1, watch: true},
  {interrupted: false, warnings: 1, watch: false},
])(
  'prints $warnings force-exit warnings with bail, interrupted=$interrupted and watch=$watch',
  async ({interrupted, warnings, watch}) => {
    const {run, runner, watcher} = setupBailRun({watch});
    mockWorkerFarm.end.mockResolvedValueOnce({forceExited: true});
    if (interrupted) {
      mockWorkerFarm.worker.mockResolvedValueOnce({
        ...createEmptyTestResult(),
        numFailingTests: 1,
      });
      runner.on('test-file-success', () =>
        watcher.setState({interrupted: true}),
      );
    }

    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      await run('first');
      expect(log).toHaveBeenCalledTimes(warnings);
      if (warnings) {
        expect(log).toHaveBeenCalledWith(
          expect.stringContaining(
            'A worker process has failed to exit gracefully',
          ),
        );
      }
    } finally {
      log.mockRestore();
    }
  },
);

describe.each([{bail: 0}, {bail: 1}])(
  'when a listener throws in workers with bail=$bail',
  ({bail}) => {
    const listenerError = new Error('listener failed');

    test('rejects with the error, and ends the workers', async () => {
      const {run, runner} = setupBailRun({bail});
      runner.on('test-file-success', () => {
        throw listenerError;
      });

      await expect(run('first', 'second')).rejects.toBe(listenerError);

      expect(mockWorkerFarm.end).toHaveBeenCalledTimes(1);
    });

    test('does not print the force-exit warning', async () => {
      const {run, runner} = setupBailRun({bail});
      mockWorkerFarm.end.mockResolvedValueOnce({forceExited: true});
      runner.on('test-file-success', () => {
        throw listenerError;
      });

      const log = jest.spyOn(console, 'error').mockImplementation(() => {});
      try {
        await expect(run('first')).rejects.toBe(listenerError);
        expect(log).not.toHaveBeenCalled();
      } finally {
        log.mockRestore();
      }
    });

    test('does not report or start other files', async () => {
      const {run, runner} = setupBailRun({bail});
      const ended = Promise.withResolvers<void>();
      const started: Array<string> = [];
      const failures: Array<string> = [];
      mockWorkerFarm.end.mockImplementationOnce(async () => {
        mockWorkerFarm.worker.mockRejectedValue(new Error('Farm is ended'));
        ended.resolve();
        await setImmediate();
        return {forceExited: false};
      });
      runner.on('test-file-start', async ([test]) => {
        started.push(test.path);
        if (test.path !== 'first') {
          await ended.promise;
        }
      });
      runner.on('test-file-success', () => {
        throw listenerError;
      });
      runner.on('test-file-failure', ([test]) => {
        failures.push(test.path);
      });

      try {
        await expect(run('first', 'second', 'third', 'queued')).rejects.toBe(
          listenerError,
        );
      } finally {
        mockWorkerFarm.worker.mockResolvedValue(createEmptyTestResult());
      }

      expect(started).toContain('second');
      expect(started).not.toContain('queued');
      expect(failures).toEqual([]);
    });
  },
);

test('an interruption on bail resolves after a listener threw', async () => {
  const {run, runner, watcher} = setupBailRun();
  const listenerError = new Error('listener failed');
  let interruption: Promise<void> | undefined;
  mockWorkerFarm.end.mockImplementationOnce(async () => {
    interruption = watcher.setState({interrupted: true});
    return {forceExited: false};
  });
  runner.on('test-file-success', () => {
    throw listenerError;
  });

  await expect(run('first')).rejects.toBe(listenerError);
  await expect(interruption).resolves.toBeUndefined();
});

test.each([{serial: true}, {serial: false}])(
  'emits test case events with their own test if a file is in two projects, serial=$serial',
  async ({serial}) => {
    const tests = ['first', 'second'].map(id => ({
      context: {
        config: makeProjectConfig({id}),
        moduleMap: {toJSON: jest.fn()},
      } as unknown as TestContext,
      path: './shared.test.js',
    }));
    const start = {
      ancestorTitles: [],
      fullName: 'a',
      mode: undefined,
      title: 'a',
    };
    const result = {
      ancestorTitles: [],
      failureDetails: [],
      failureMessages: [],
      fullName: 'a',
      numPassingAsserts: 0,
      status: 'passed' as const,
      title: 'a',
    };
    for (const {path} of tests) {
      if (serial) {
        jest
          .mocked(runTest)
          .mockImplementationOnce(
            async (
              _path,
              _globalConfig,
              _config,
              _resolver,
              _context,
              send,
            ) => {
              await send!('test-case-start', [path, start]);
              await send!('test-case-result', [path, result]);
              return createEmptyTestResult();
            },
          );
      } else {
        mockWorkerFarm.worker.mockImplementationOnce(() =>
          Object.assign(Promise.resolve(createEmptyTestResult()), {
            UNSTABLE_onCustomMessage(listener: (message: unknown) => void) {
              listener(['test-case-start', [path, start]]);
              listener(['test-case-result', [path, result]]);
            },
          }),
        );
      }
    }
    const runner = new TestRunner(makeGlobalConfig({maxWorkers: 2}), {});
    const started: Array<unknown> = [];
    const finished: Array<unknown> = [];
    runner.on('test-case-start', event => {
      started.push(event[2]);
    });
    runner.on('test-case-result', event => {
      finished.push(event[2]);
    });

    await runner.runTests(tests, new TestWatcher({isWatchMode: false}), {
      serial,
    });

    for (const emitted of [started, finished]) {
      expect(emitted).toHaveLength(2);
      expect(emitted[0]).toBe(tests[0]);
      expect(emitted[1]).toBe(tests[1]);
    }
  },
);

test('assign process.env.JEST_WORKER_ID = 1 when in runInBand mode', async () => {
  const globalConfig = makeGlobalConfig({maxWorkers: 1, watch: false});
  const config = makeProjectConfig({rootDir: '/path/'});
  const context = {config} as TestContext;

  await new TestRunner(globalConfig, {}).runTests(
    [{context, path: './file.test.js'}],
    new TestWatcher({isWatchMode: globalConfig.watch}),
    {serial: true},
  );

  expect(process.env.JEST_WORKER_ID).toBe('1');
});

describe('a worker that dies', () => {
  const start = (fullName: string) => ['test-case-start', ['a', {fullName}]];
  const finish = (fullName: string) => ['test-case-result', ['a', {fullName}]];

  const runUntilCrash = async (messages: Array<unknown>, crash: unknown) => {
    const {promise, reject} = Promise.withResolvers<TestResult>();
    mockWorkerFarm.worker.mockReturnValueOnce(
      Object.assign(promise, {
        UNSTABLE_onCustomMessage(listener: (message: unknown) => void) {
          for (const message of messages) listener(message);
          reject(crash);
        },
      }),
    );
    const runner = new TestRunner(makeGlobalConfig({maxWorkers: 2}), {});
    const onFailure = jest.fn<(error: unknown) => void>();
    runner.on('test-file-failure', ([, error]) => onFailure(error));
    const context = {
      config: makeProjectConfig({rootDir: '/path/'}),
      moduleMap: {toJSON: jest.fn()},
    } as unknown as TestContext;
    await runner.runTests(
      [{context, path: 'a'}],
      new TestWatcher({isWatchMode: false}),
      {serial: false},
    );
    expect(onFailure).toHaveBeenCalledTimes(1);
    return onFailure.mock.calls[0][0] as Error;
  };

  test('names the tests that were running', async () => {
    const error = await runUntilCrash(
      [start('first'), finish('first'), start('second $&'), start('third')],
      new Error('out of memory'),
    );

    const message =
      'out of memory\n\nRunning when this happened:\n  second $&\n  third';
    expect(error.message).toBe(message);
    expect(error.stack).toMatch(/^Error: out of memory\n\n.*\n.*\n.*\n +at /);
    expect(error.stack).toContain(message);
  });

  test('keeps the message if the stack is not a string', async () => {
    const crash = new Error('out of memory');
    for (const stack of [[{}], undefined]) {
      Object.assign(crash, {message: 'out of memory', stack});
      const error = await runUntilCrash([start('first')], crash);

      expect(error.message).toBe(
        'out of memory\n\nRunning when this happened:\n  first',
      );
      expect(error.stack).toBe('');
    }
  });

  test('names only the tests of the last attempt when the file ran again', async () => {
    const error = await runUntilCrash(
      [['worker-start'], start('first'), ['worker-start'], start('second')],
      new Error('retries exceeded'),
    );

    expect(error.message).toBe(
      'retries exceeded\n\nRunning when this happened:\n  second',
    );
  });

  test('names a test once while others with its name end', async () => {
    const same = 'same name';
    const message = 'out of memory\n\nRunning when this happened:\n  same name';
    const starts = [start(same), start(same), start(same)];

    for (const finished of [0, 1, 2]) {
      const error = await runUntilCrash(
        [...starts, ...Array.from({length: finished}, () => finish(same))],
        new Error('out of memory'),
      );
      expect(error.message).toBe(message);
    }
    const error = await runUntilCrash(
      [...starts, finish(same), finish(same), finish(same)],
      new Error('out of memory'),
    );
    expect(error.message).toBe('out of memory');
  });

  test('keeps the error when no test was running', async () => {
    const error = await runUntilCrash(
      [start('first'), finish('first')],
      new Error('out of memory'),
    );

    expect(error.message).toBe('out of memory');
  });

  test('keeps a thrown value that is not an error', async () => {
    expect(await runUntilCrash([start('first')], 'a string')).toBe('a string');
  });
});

describe('`testNamePattern` in the options of a test', () => {
  const globalConfig = makeGlobalConfig({
    maxWorkers: 2,
    testNamePattern: 'global',
  });
  const context = {
    config: makeProjectConfig({rootDir: '/path/'}),
    moduleMap: {toJSON: jest.fn()},
  } as unknown as TestContext;
  const runTests = (serial: boolean) =>
    new TestRunner(globalConfig, {}).runTests(
      [
        {context, options: {testNamePattern: 'own'}, path: 'own'},
        {context, options: {testNamePattern: ''}, path: 'empty'},
        {context, options: {}, path: 'noPattern'},
        {context, path: 'noOptions'},
      ],
      new TestWatcher({isWatchMode: false}),
      {serial},
    );
  const expected = [
    ['own', {...globalConfig, testNamePattern: 'own'}],
    ['empty', {...globalConfig, testNamePattern: ''}],
    ['noPattern', globalConfig],
    ['noOptions', globalConfig],
  ];

  test('replaces the global pattern for that file in a worker', async () => {
    await runTests(false);

    expect(
      mockWorkerFarm.worker.mock.calls.map(([data]) => [
        data.path,
        data.globalConfig,
      ]),
    ).toEqual(expected);
  });

  test('replaces the global pattern for that file in band', async () => {
    await runTests(true);

    expect(
      jest.mocked(runTest).mock.calls.map(([path, config]) => [path, config]),
    ).toEqual(expected);
  });

  test.each([true, false])(
    'fails the file if the pattern is not a string, serial=%s',
    async serial => {
      const runner = new TestRunner(globalConfig, {});
      const onFailure = jest.fn();
      runner.on('test-file-failure', ([, error]) => {
        onFailure(error.message);
      });
      const exitListeners = process.listeners('exit');

      await runner.runTests(
        // @ts-expect-error: a JavaScript runner can pass a regular expression
        [{context, options: {testNamePattern: /own/}, path: 'own'}],
        new TestWatcher({isWatchMode: false}),
        {serial},
      );

      expect(onFailure).toHaveBeenCalledWith(
        'The `testNamePattern` in the `options` of a test must be a string.',
      );
      expect(process.listeners('exit')).toEqual(exitListeners);
    },
  );
});

test('does not send `runOptions` to the workers', async () => {
  const context = {
    config: makeProjectConfig({rootDir: '/path/'}),
    moduleMap: {toJSON: jest.fn()},
  } as unknown as TestContext;

  await new TestRunner(makeGlobalConfig({maxWorkers: 2}), {
    runOptions: {callback() {}},
  }).runTests(
    [{context, path: './file.test.js'}],
    new TestWatcher({isWatchMode: false}),
    {serial: false},
  );

  expect(mockWorkerFarm.worker.mock.calls[0][0].context).not.toHaveProperty(
    'runOptions',
  );
});

describe('in band', () => {
  const setupInBandRun = () => {
    const context = {config: makeProjectConfig()} as TestContext;
    const runner = new TestRunner(makeGlobalConfig(), {});
    const started: Array<string> = [];
    runner.on('test-file-start', ([test]) => {
      started.push(test.path);
    });
    const run = (...paths: Array<string>) =>
      runner.runTests(
        paths.map(path => ({context, path})),
        new TestWatcher({isWatchMode: false}),
        {serial: true},
      );
    return {run, runner, started};
  };

  test.each(['test-file-success', 'test-file-failure'] as const)(
    'rejects with the error of a `%s` listener, and starts no other file',
    async eventName => {
      const {run, runner, started} = setupInBandRun();
      const listenerError = new Error('listener failed');
      const reported: Array<string> = [];
      if (eventName === 'test-file-failure') {
        jest.mocked(runTest).mockRejectedValueOnce(new Error('test failed'));
      }
      for (const name of ['test-file-success', 'test-file-failure'] as const) {
        runner.on(name, ([test]) => {
          reported.push(`${name} ${test.path}`);
          throw listenerError;
        });
      }

      await expect(run('first', 'second', 'third')).rejects.toBe(listenerError);

      expect(started).toEqual(['first']);
      expect(reported).toEqual([`${eventName} first`]);
    },
  );

  test('goes on with the next file after a file that cannot run', async () => {
    const {run, runner, started} = setupInBandRun();
    const testError = new Error('test failed');
    const failures: Array<unknown> = [];
    jest.mocked(runTest).mockRejectedValueOnce(testError);
    runner.on('test-file-failure', ([test, error]) => {
      failures.push([test.path, error]);
    });

    await run('first', 'second');

    expect(started).toEqual(['first', 'second']);
    expect(failures).toEqual([['first', testError]]);
  });

  test('goes on with the next file after a start listener threw', async () => {
    const {run, runner, started} = setupInBandRun();
    const listenerError = new Error('listener failed');
    const failures: Array<unknown> = [];
    runner.on('test-file-start', ([test]) => {
      if (test.path === 'first') {
        throw listenerError;
      }
    });
    runner.on('test-file-failure', ([test, error]) => {
      failures.push([test.path, error]);
    });

    await run('first', 'second');

    expect(started).toEqual(['first', 'second']);
    expect(failures).toEqual([['first', listenerError]]);
    expect(runTest).toHaveBeenCalledTimes(1);
  });
});

describe('functions in `testEnvironmentOptions`', () => {
  const runWith = (
    testEnvironmentOptions: Record<string, unknown>,
    {serial = false, workerThreads = false} = {},
  ) => {
    const context = {
      config: makeProjectConfig({testEnvironmentOptions}),
      moduleMap: {toJSON: jest.fn()},
    } as unknown as TestContext;
    return new TestRunner(
      {...makeGlobalConfig({maxWorkers: 2}), workerThreads},
      {},
    ).runTests(
      [{context, path: './file.test.js'}],
      new TestWatcher({isWatchMode: false}),
      {serial},
    );
  };

  beforeEach(() => {
    jest.mocked(Worker).mockClear();
    jest.mocked(runTest).mockClear();
  });

  test.each([
    [{hook() {}}, 'testEnvironmentOptions.hook'],
    [{hooks: {check: () => 42}}, 'testEnvironmentOptions.hooks.check'],
    [{hooks: ['a', () => 42]}, 'testEnvironmentOptions.hooks.1'],
    [
      {hooks: Object.assign(Object.create(null), {check: () => 42})},
      'testEnvironmentOptions.hooks.check',
    ],
  ])('throws for %p before it starts workers', async (options, name) => {
    await expect(runWith(options)).rejects.toThrow(
      `The \`${name}\` option is a function, which can't be sent to a worker.`,
    );
    expect(Worker).not.toHaveBeenCalled();
  });

  test('passes them to the test with `runInBand`', async () => {
    await runWith(
      {check: () => 42, hooks: [() => 'in an array']},
      {serial: true},
    );

    expect(Worker).not.toHaveBeenCalled();
    expect(runTest).toHaveBeenCalledTimes(1);
    const {testEnvironmentOptions} = jest.mocked(runTest).mock.calls[0][2];
    const {check, hooks} = testEnvironmentOptions as {
      check: () => number;
      hooks: Array<() => string>;
    };
    expect(check()).toBe(42);
    expect(hooks[0]()).toBe('in an array');
  });

  test('accepts other values', async () => {
    class Jar {
      check = () => 42;
    }
    const cyclic: Record<string, unknown> = {url: 'http://localhost'};
    cyclic.self = cyclic;

    await runWith({cyclic, jar: new Jar(), list: [1, null, undefined]});

    expect(Worker).toHaveBeenCalledTimes(1);
  });

  test('accepts an object that has its own JSON', async () => {
    const toJSON = jest.fn();

    await runWith({hooks: {check: () => 42, toJSON}});

    expect(toJSON).not.toHaveBeenCalled();
    expect(Worker).toHaveBeenCalledTimes(1);
  });

  test('throws for an object that has its own JSON with worker threads', async () => {
    await expect(
      runWith(
        {hooks: {check: () => 42, toJSON: () => ({})}},
        {workerThreads: true},
      ),
    ).rejects.toThrow(
      "The `testEnvironmentOptions.hooks.check` option is a function, which can't be sent to a worker.",
    );
    expect(Worker).not.toHaveBeenCalled();
  });

  test('accepts hidden functions and does not run getters', async () => {
    const getter = jest.fn();
    const hooks = Object.defineProperty({}, 'hidden', {value: () => 42});
    Object.defineProperty(hooks, 'check', {enumerable: true, get: getter});

    await runWith({hooks});

    expect(getter).not.toHaveBeenCalled();
    expect(Worker).toHaveBeenCalledTimes(1);
  });
});
