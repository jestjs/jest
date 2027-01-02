/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 */

import {setImmediate} from 'node:timers/promises';
import {runInNewContext} from 'node:vm';
import exit from 'exit-x';
import {
  AgentReporter,
  CoverageReporter,
  DefaultReporter,
  GitHubActionsReporter,
  NotifyReporter,
  SummaryReporter,
  VerboseReporter,
} from '@jest/reporters';
import {buildFailureTestResult} from '@jest/test-result';
import {makeGlobalConfig, makeProjectConfig} from '@jest/test-utils';
import * as transform from '@jest/transform';
import {TestWatcher} from 'jest-watcher';
import {createTestScheduler} from '../TestScheduler';
import * as testSchedulerHelper from '../testSchedulerHelper';
import * as runGlobalHook from '../runGlobalHook';

jest
  .mock('ci-info', () => ({GITHUB_ACTIONS: true}))
  .mock('@jest/reporters')
  .mock(
    '/custom-reporter.js',
    () =>
      jest.fn(() => ({
        onTestStart() {},
      })),
    {virtual: true},
  )
  .mock('/node_modules/ignored-reporter.js', () => jest.fn(), {virtual: true})
  .mock('@jest/transform', () => {
    return {
      __esModule: true,
      ...jest.requireActual('@jest/transform'),
    };
  })
  .mock('exit-x', () => ({__esModule: true, default: jest.fn()}));
const mockSerialRunner = {
  isSerial: true,
  runTests: jest.fn(),
};
jest.mock('jest-runner-serial', () => jest.fn(() => mockSerialRunner), {
  virtual: true,
});

const mockParallelRunner = {
  runTests: jest.fn(),
};
jest.mock('jest-runner-parallel', () => jest.fn(() => mockParallelRunner), {
  virtual: true,
});

const spyShouldRunInBand = jest.spyOn(testSchedulerHelper, 'shouldRunInBand');

const spyRunGlobalHook = jest.spyOn(runGlobalHook, 'default');

beforeEach(() => {
  mockSerialRunner.runTests.mockClear();
  mockParallelRunner.runTests.mockClear();
  spyShouldRunInBand.mockClear();
  spyRunGlobalHook.mockClear();
  exit.mockClear();
});

const AGENT_ENV_VARS = [
  'AI_AGENT',
  'AUGMENT_AGENT',
  'CLAUDE_CODE',
  'CLAUDECODE',
  'CODEX_SANDBOX',
  'CODEX_THREAD_ID',
  'CURSOR_AGENT',
  'GEMINI_CLI',
  'GOOSE_PROVIDER',
  'OPENCODE',
  'REPL_ID',
];

describe('reporters', () => {
  const CustomReporter = require('/custom-reporter.js');
  const IgnoredReporter = require('/node_modules/ignored-reporter.js');
  const savedAgentEnv = {};
  let spyCreateScriptTransformer;
  const mockWatcher = {
    isInterrupted: jest.fn(() => false),
    isWatchMode: jest.fn(() => false),
    setState: jest.fn(),
  };

  // Helper: createTestScheduler + scheduleTests([]) so reporters are set up.
  const setupScheduler = async config => {
    const scheduler = await createTestScheduler(config, {});
    await scheduler.scheduleTests([], mockWatcher);
    return scheduler;
  };

  beforeEach(() => {
    spyCreateScriptTransformer = jest.spyOn(
      transform,
      'createScriptTransformer',
    );
    for (const key of AGENT_ENV_VARS) {
      savedAgentEnv[key] = process.env[key];
      delete process.env[key];
    }
  });

  afterEach(() => {
    spyCreateScriptTransformer.mockRestore();
    jest.clearAllMocks();
    for (const key of AGENT_ENV_VARS) {
      if (savedAgentEnv[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = savedAgentEnv[key];
      }
    }
  });

  test('works with default value', async () => {
    await setupScheduler(
      makeGlobalConfig({
        reporters: undefined,
      }),
    );

    expect(DefaultReporter).toHaveBeenCalledTimes(1);
    expect(VerboseReporter).toHaveBeenCalledTimes(0);
    expect(GitHubActionsReporter).toHaveBeenCalledTimes(0);
    expect(NotifyReporter).toHaveBeenCalledTimes(0);
    expect(CoverageReporter).toHaveBeenCalledTimes(0);
    expect(SummaryReporter).toHaveBeenCalledTimes(1);
  });

  test('uses agent reporter when AI agent is detected', async () => {
    process.env.AI_AGENT = '1';
    try {
      await setupScheduler(
        makeGlobalConfig({
          reporters: undefined,
        }),
      );

      expect(AgentReporter).toHaveBeenCalledTimes(1);
      expect(DefaultReporter).toHaveBeenCalledTimes(0);
      expect(SummaryReporter).toHaveBeenCalledTimes(1);
    } finally {
      delete process.env.AI_AGENT;
    }
  });

  test('does not enable any reporters, if empty list is passed', async () => {
    await setupScheduler(
      makeGlobalConfig({
        reporters: [],
      }),
    );

    expect(DefaultReporter).toHaveBeenCalledTimes(0);
    expect(VerboseReporter).toHaveBeenCalledTimes(0);
    expect(GitHubActionsReporter).toHaveBeenCalledTimes(0);
    expect(NotifyReporter).toHaveBeenCalledTimes(0);
    expect(CoverageReporter).toHaveBeenCalledTimes(0);
    expect(SummaryReporter).toHaveBeenCalledTimes(0);
  });

  test('sets up default reporters', async () => {
    await setupScheduler(
      makeGlobalConfig({
        reporters: [['default', {}]],
      }),
    );

    expect(DefaultReporter).toHaveBeenCalledTimes(1);
    expect(VerboseReporter).toHaveBeenCalledTimes(0);
    expect(GitHubActionsReporter).toHaveBeenCalledTimes(0);
    expect(NotifyReporter).toHaveBeenCalledTimes(0);
    expect(CoverageReporter).toHaveBeenCalledTimes(0);
    expect(SummaryReporter).toHaveBeenCalledTimes(1);
  });

  test('sets up verbose reporter', async () => {
    await setupScheduler(
      makeGlobalConfig({
        reporters: [['default', {}]],
        verbose: true,
      }),
    );

    expect(DefaultReporter).toHaveBeenCalledTimes(0);
    expect(VerboseReporter).toHaveBeenCalledTimes(1);
    expect(GitHubActionsReporter).toHaveBeenCalledTimes(0);
    expect(NotifyReporter).toHaveBeenCalledTimes(0);
    expect(CoverageReporter).toHaveBeenCalledTimes(0);
    expect(SummaryReporter).toHaveBeenCalledTimes(1);
  });

  test('sets up github actions reporter', async () => {
    await setupScheduler(
      makeGlobalConfig({
        reporters: [
          ['default', {}],
          ['github-actions', {}],
        ],
      }),
    );

    expect(DefaultReporter).toHaveBeenCalledTimes(1);
    expect(VerboseReporter).toHaveBeenCalledTimes(0);
    expect(GitHubActionsReporter).toHaveBeenCalledTimes(1);
    expect(NotifyReporter).toHaveBeenCalledTimes(0);
    expect(CoverageReporter).toHaveBeenCalledTimes(0);
    expect(SummaryReporter).toHaveBeenCalledTimes(1);
  });

  test('sets up notify reporter', async () => {
    await setupScheduler(
      makeGlobalConfig({
        notify: true,
        reporters: [['default', {}]],
      }),
    );

    expect(DefaultReporter).toHaveBeenCalledTimes(1);
    expect(VerboseReporter).toHaveBeenCalledTimes(0);
    expect(GitHubActionsReporter).toHaveBeenCalledTimes(0);
    expect(NotifyReporter).toHaveBeenCalledTimes(1);
    expect(CoverageReporter).toHaveBeenCalledTimes(0);
    expect(SummaryReporter).toHaveBeenCalledTimes(1);
  });

  test('sets up coverage reporter', async () => {
    await setupScheduler(
      makeGlobalConfig({
        collectCoverage: true,
        reporters: [['default', {}]],
      }),
    );

    expect(DefaultReporter).toHaveBeenCalledTimes(1);
    expect(VerboseReporter).toHaveBeenCalledTimes(0);
    expect(GitHubActionsReporter).toHaveBeenCalledTimes(0);
    expect(NotifyReporter).toHaveBeenCalledTimes(0);
    expect(CoverageReporter).toHaveBeenCalledTimes(1);
    expect(SummaryReporter).toHaveBeenCalledTimes(1);
  });

  test('allows enabling summary reporter separately', async () => {
    await setupScheduler(
      makeGlobalConfig({
        reporters: [['summary', {}]],
      }),
    );

    expect(DefaultReporter).toHaveBeenCalledTimes(0);
    expect(VerboseReporter).toHaveBeenCalledTimes(0);
    expect(GitHubActionsReporter).toHaveBeenCalledTimes(0);
    expect(NotifyReporter).toHaveBeenCalledTimes(0);
    expect(CoverageReporter).toHaveBeenCalledTimes(0);
    expect(SummaryReporter).toHaveBeenCalledTimes(1);
  });

  test('sets up custom reporter', async () => {
    await setupScheduler(
      makeGlobalConfig({
        reporters: [
          ['default', {}],
          ['/custom-reporter.js', {}],
        ],
      }),
    );

    expect(DefaultReporter).toHaveBeenCalledTimes(1);
    expect(VerboseReporter).toHaveBeenCalledTimes(0);
    expect(GitHubActionsReporter).toHaveBeenCalledTimes(0);
    expect(NotifyReporter).toHaveBeenCalledTimes(0);
    expect(CoverageReporter).toHaveBeenCalledTimes(0);
    expect(SummaryReporter).toHaveBeenCalledTimes(1);
    expect(CustomReporter).toHaveBeenCalledTimes(1);
    expect(spyCreateScriptTransformer).not.toHaveBeenCalled();
  });

  test.each([
    ['matching the global rootDir', '/second', 1],
    ['of the first project when no rootDir matches', '/other', 0],
  ])(
    'uses the project config %s for reporters that are not ignored',
    async (_name, rootDir, index) => {
      const transform = [['\\.js$', '/transformer.js', {}]];
      const configs = ['/first', '/second'].map(rootDir =>
        makeProjectConfig({
          rootDir,
          transform,
          transformIgnorePatterns: ['\\.pnp\\.', '/node_modules/'],
        }),
      );
      const requireAndTranspileModule = jest
        .fn()
        .mockResolvedValue(CustomReporter);
      spyCreateScriptTransformer.mockResolvedValue({requireAndTranspileModule});
      const scheduler = await createTestScheduler(
        makeGlobalConfig({
          reporters: [
            ['/custom-reporter.js', {}],
            ['/node_modules/ignored-reporter.js', {}],
            ['/another-reporter.js', {}],
          ],
          rootDir,
        }),
        {},
        configs,
      );

      await scheduler._setupReporters([]);

      expect(spyCreateScriptTransformer).toHaveBeenCalledTimes(1);
      expect(spyCreateScriptTransformer).toHaveBeenCalledWith(configs[index]);
      expect(IgnoredReporter).toHaveBeenCalledTimes(1);
      expect(requireAndTranspileModule.mock.calls).toEqual([
        ['/custom-reporter.js'],
        ['/another-reporter.js'],
      ]);
    },
  );

  test('does not create a transformer for an ignored reporter', async () => {
    const scheduler = await createTestScheduler(
      makeGlobalConfig({
        reporters: [['/node_modules/ignored-reporter.js', {}]],
      }),
      {},
      [
        makeProjectConfig({
          transform: [['\\.js$', '/transformer.js', {}]],
          transformIgnorePatterns: ['/node_modules/'],
        }),
      ],
    );

    await scheduler._setupReporters([]);

    expect(IgnoredReporter).toHaveBeenCalledTimes(1);
    expect(spyCreateScriptTransformer).not.toHaveBeenCalled();
  });

  test('does not create a transformer when the project has no transforms', async () => {
    const scheduler = await createTestScheduler(
      makeGlobalConfig({reporters: [['/custom-reporter.js', {}]]}),
      {},
      [makeProjectConfig({transform: []})],
    );

    await scheduler._setupReporters([]);

    expect(CustomReporter).toHaveBeenCalledTimes(1);
    expect(spyCreateScriptTransformer).not.toHaveBeenCalled();
  });

  test('includes the reporter path when creating the transformer fails', async () => {
    spyCreateScriptTransformer.mockRejectedValue(
      new Error('Broken transformer'),
    );
    const scheduler = await createTestScheduler(
      makeGlobalConfig({reporters: [['/custom-reporter.js', {}]]}),
      {},
      [makeProjectConfig({transform: [['\\.js$', '/transformer.js', {}]]})],
    );

    await expect(scheduler._setupReporters([])).rejects.toThrow(
      /adding the reporter at path "[^"]*\/custom-reporter\.js[^"]*"\.\nBroken transformer/,
    );
  });
});

test('.addReporter() .removeReporter()', async () => {
  const scheduler = await createTestScheduler(makeGlobalConfig(), {});
  const reporter = new SummaryReporter();
  scheduler.addReporter(reporter);
  expect(scheduler._dispatcher._reporters).toContain(reporter);
  scheduler.removeReporter(SummaryReporter);
  expect(scheduler._dispatcher._reporters).not.toContain(reporter);
});

describe('scheduleTests should always dispatch runStart and runComplete events', () => {
  const mockReporter = {
    onRunComplete: jest.fn(),
    onRunStart: jest.fn(),
  };

  const errorMsg = 'runtime-error';
  let scheduler, t;

  beforeEach(async () => {
    mockReporter.onRunStart.mockClear();
    mockReporter.onRunComplete.mockClear();

    t = {
      context: {
        config: makeProjectConfig({
          moduleFileExtensions: ['.js'],
          rootDir: './',
          runner: 'jest-runner-serial',
          transform: [],
        }),
        hasteFS: {
          matchFiles: jest.fn(() => []),
        },
      },
      path: './test/path.js',
    };

    scheduler = await createTestScheduler(makeGlobalConfig(), {});
    scheduler.addReporter(mockReporter);
  });

  test.each([undefined, '', 'formatted by the runner'])(
    'reports a custom runner error with failureMessage %p',
    async failureMessage => {
      const error = {message: 'failed to load the suite', stack: ''};
      mockSerialRunner.runTests.mockImplementationOnce(
        (_tests, _watcher, _onStart, onResult) =>
          onResult(t, {
            ...buildFailureTestResult(t.path, error),
            failureMessage,
          }),
      );

      await scheduler.scheduleTests([t], new TestWatcher({isWatchMode: false}));

      const [, result] = mockReporter.onRunComplete.mock.calls[0];
      expect(result.numFailedTestSuites).toBe(1);
      expect(result.testResults[0].failureMessage).toContain(
        failureMessage || error.message,
      );
    },
  );

  test('during normal run', async () => {
    expect.hasAssertions();
    const result = await scheduler.scheduleTests([t], {
      isInterrupted: jest.fn(),
      isWatchMode: () => true,
      setState: jest.fn(),
    });

    expect(result.numTotalTestSuites).toBe(1);

    expect(mockReporter.onRunStart).toHaveBeenCalledTimes(1);
    expect(mockReporter.onRunComplete).toHaveBeenCalledTimes(1);
    const aggregatedResult = mockReporter.onRunComplete.mock.calls[0][1];
    expect(aggregatedResult.runExecError).toBeUndefined();

    expect(aggregatedResult).toEqual(result);
  });

  test.each([false, true])(
    'bails before a custom runner that ignores the watcher starts another file (watch=%s)',
    async watch => {
      scheduler = await createTestScheduler(makeGlobalConfig({bail: 1}), {});
      scheduler.addReporter(mockReporter);
      const started = [];
      mockSerialRunner.runTests.mockImplementationOnce(
        async (tests, _watcher, onStart, onResult, onFailure) => {
          // Like jest-light-runner, only wait for the callbacks between files.
          for (const test of tests) {
            try {
              await onStart(test);
              started.push(test.path);
              await onResult(test, {
                numFailingTests: 1,
                snapshot: {},
                testResults: [{}],
              });
            } catch (error) {
              await onFailure(test, error);
            }
          }
        },
      );

      const result = await scheduler.scheduleTests(
        [t, {...t, path: './test/next.js'}],
        new TestWatcher({isWatchMode: watch}),
      );

      expect(result.wasInterrupted).toBe(true);
      expect(started).toEqual([t.path]);
      expect(mockReporter.onRunComplete).toHaveBeenCalledTimes(1);
    },
  );

  test('rejects with an onRunComplete error on bail', async () => {
    scheduler = await createTestScheduler(makeGlobalConfig({bail: 1}), {});
    const error = new Error('completion reporter failed');
    scheduler.addReporter(mockReporter);
    mockReporter.onRunComplete.mockRejectedValueOnce(error);
    mockSerialRunner.runTests.mockImplementationOnce(
      (_tests, _watcher, _onStart, onResult) =>
        onResult(t, {numFailingTests: 1, snapshot: {}, testResults: [{}]}),
    );

    await expect(
      scheduler.scheduleTests([t], new TestWatcher({isWatchMode: false})),
    ).rejects.toBe(error);
    expect(mockReporter.onRunComplete).toHaveBeenCalledTimes(1);
  });

  test('a custom runner can clean up after a bail', async () => {
    scheduler = await createTestScheduler(makeGlobalConfig({bail: 1}), {});
    const cleanUp = jest.fn();
    const started = [];
    mockSerialRunner.runTests.mockImplementationOnce(
      async (tests, _watcher, _onStart, onResult) => {
        try {
          for (const test of tests) {
            started.push(test.path);
            await onResult(test, {
              numFailingTests: 1,
              snapshot: {},
              testResults: [{}],
            });
          }
        } finally {
          cleanUp();
        }
      },
    );

    await scheduler.scheduleTests(
      [t, {...t, path: './test/next.js'}],
      new TestWatcher({isWatchMode: false}),
    );
    await setImmediate();

    expect(cleanUp).toHaveBeenCalledTimes(1);
    expect(started).toEqual([t.path]);
  });

  test('a custom runner that reports the rejection after a bail does not run another file', async () => {
    scheduler = await createTestScheduler(makeGlobalConfig({bail: 1}), {});
    const ran = [];
    mockSerialRunner.runTests.mockImplementationOnce(
      async (tests, _watcher, _onStart, onResult, onFailure) => {
        for (const test of tests) {
          ran.push(test.path);
          try {
            await onResult(test, {
              numFailingTests: 1,
              snapshot: {},
              testResults: [{}],
            });
          } catch (error) {
            await onFailure(test, error);
          }
        }
      },
    );

    await scheduler.scheduleTests(
      [t, {...t, path: './test/next.js'}],
      new TestWatcher({isWatchMode: false}),
    );
    await setImmediate();

    expect(ran).toEqual([t.path]);
  });

  test('reports failures in a new run after a bail', async () => {
    scheduler = await createTestScheduler(makeGlobalConfig({bail: 1}), {});
    mockSerialRunner.runTests
      .mockImplementationOnce((_tests, _watcher, _onStart, onResult) =>
        onResult(t, {numFailingTests: 1, snapshot: {}, testResults: [{}]}),
      )
      .mockImplementationOnce(
        (_tests, _watcher, _onStart, _onResult, onFailure) =>
          onFailure(t, new Error('cannot run')),
      );

    await scheduler.scheduleTests([t], new TestWatcher({isWatchMode: false}));
    const result = await scheduler.scheduleTests(
      [t],
      new TestWatcher({isWatchMode: false}),
    );

    expect(result.numRuntimeErrorTestSuites).toBe(1);
  });

  test.each([false, true])(
    'reports a file reporter error during bail (watch=%s)',
    async watch => {
      scheduler = await createTestScheduler(makeGlobalConfig({bail: 1}), {});
      const error = new Error('file reporter failed');
      scheduler.addReporter({
        ...mockReporter,
        onTestFileResult: jest.fn().mockRejectedValue(error),
      });
      mockSerialRunner.runTests.mockImplementationOnce(
        (_tests, _watcher, _onStart, onResult) =>
          onResult(t, {numFailingTests: 1, snapshot: {}, testResults: [{}]}),
      );
      const log = jest.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const watcher = new TestWatcher({isWatchMode: watch});
        const result = await scheduler.scheduleTests([t], watcher);
        expect(mockReporter.onRunComplete).toHaveBeenCalledTimes(1);
        expect(result.runExecError.message).toBe(error.message);
        expect(log).toHaveBeenCalledWith(error);
      } finally {
        log.mockRestore();
      }
    },
  );

  test.each`
    runtimeError                                  | message
    ${errorMsg}                                   | ${errorMsg}
    ${123}                                        | ${'123'}
    ${new Error(errorMsg)}                        | ${errorMsg}
    ${{message: errorMsg}}                        | ${errorMsg}
    ${{message: errorMsg, stack: 'stack-string'}} | ${errorMsg}
    ${`${errorMsg}\n Require stack:xxxx`}         | ${errorMsg}
  `('with runtime error: $runtimeError', async ({runtimeError, message}) => {
    expect.hasAssertions();

    const spyCreateScriptTransformer = jest.spyOn(
      transform,
      'createScriptTransformer',
    );
    spyCreateScriptTransformer.mockImplementation(async () => {
      throw runtimeError;
    });

    await expect(
      scheduler.scheduleTests([t], {
        isInterrupted: jest.fn(),
        isWatchMode: () => true,
        setState: jest.fn(),
      }),
    ).rejects.toEqual(runtimeError);

    expect(mockReporter.onRunStart).toHaveBeenCalledTimes(1);
    expect(mockReporter.onRunComplete).toHaveBeenCalledTimes(1);
    const aggregatedResult = mockReporter.onRunComplete.mock.calls[0][1];
    expect(aggregatedResult.runExecError.message).toEqual(message);
    expect(aggregatedResult.runExecError.stack.length).toBeGreaterThan(0);

    spyCreateScriptTransformer.mockRestore();
  });

  const circular = {code: 42};
  circular.self = circular;
  const files = Array.from({length: 50}, (_, index) => `file-${index}.js`);
  const longCircular = {files};
  longCircular.self = longCircular;

  test.each([
    ['a bigint', 1n, '1n'],
    ['a symbol', Symbol('failed'), 'Symbol(failed)'],
    ['a function', function failed() {}, '[Function: failed]'],
    [
      'a circular object',
      circular,
      '<ref *1> { code: 42, self: [Circular *1] }',
    ],
    [
      'a long circular object',
      longCircular,
      `<ref *1> { files: [ '${files.join("', '")}' ], self: [Circular *1] }`,
    ],
  ])(
    'ends the run if the runner throws %s',
    async (_description, error, message) => {
      mockSerialRunner.runTests.mockImplementationOnce(() => {
        throw error;
      });

      await expect(
        scheduler.scheduleTests([t], new TestWatcher({isWatchMode: false})),
      ).rejects.toBe(error);

      expect(mockReporter.onRunComplete).toHaveBeenCalledTimes(1);
      const [, {runExecError}] = mockReporter.onRunComplete.mock.calls[0];
      expect(runExecError.message).toBe(message);
      expect(runExecError.stack).toContain(message);
    },
  );

  test.each`
    watchMode | isInterrupted | hasExecError
    ${false}  | ${false}      | ${true}
    ${true}   | ${false}      | ${true}
    ${true}   | ${true}       | ${false}
  `(
    'with runner exception: watchMode=$watchMode, isInterrupted=$isInterrupted',
    async ({watchMode, isInterrupted, hasExecError}) => {
      expect.hasAssertions();

      mockSerialRunner.runTests.mockImplementation(() => {
        throw errorMsg;
      });

      try {
        const result = await scheduler.scheduleTests([t], {
          isInterrupted: () => isInterrupted,
          isWatchMode: () => watchMode,
          setState: jest.fn(),
        });
        if (hasExecError) {
          throw new Error('should throw exception');
        }
        expect(result.runExecError).toBeUndefined();
      } catch (error) {
        expect(error).toEqual(errorMsg);
      }

      expect(mockReporter.onRunStart).toHaveBeenCalledTimes(1);
      expect(mockReporter.onRunComplete).toHaveBeenCalledTimes(1);

      const aggregatedResult = mockReporter.onRunComplete.mock.calls[0][1];
      if (hasExecError) {
        expect(aggregatedResult.runExecError.message).toEqual(errorMsg);
        expect(aggregatedResult.runExecError.stack.length).toBeGreaterThan(0);
      } else {
        expect(aggregatedResult.runExecError).toBeUndefined();
      }

      mockSerialRunner.runTests.mockReset();
    },
  );
});

test('schedule tests run in parallel per default', async () => {
  const scheduler = await createTestScheduler(makeGlobalConfig(), {});
  const test = {
    context: {
      config: makeProjectConfig({
        moduleFileExtensions: ['.js'],
        runner: 'jest-runner-parallel',
        transform: [],
      }),
      hasteFS: {
        matchFiles: jest.fn(() => []),
      },
    },
    path: './test/path.js',
  };
  const tests = [test, test];

  await scheduler.scheduleTests(tests, {isInterrupted: jest.fn()});

  expect(mockParallelRunner.runTests).toHaveBeenCalled();
  expect(mockParallelRunner.runTests.mock.calls[0][5].serial).toBeFalsy();
});

test('schedule tests run in serial if the runner flags them', async () => {
  const scheduler = await createTestScheduler(makeGlobalConfig(), {});
  const test = {
    context: {
      config: makeProjectConfig({
        moduleFileExtensions: ['.js'],
        runner: 'jest-runner-serial',
        transform: [],
      }),
      hasteFS: {
        matchFiles: jest.fn(() => []),
      },
    },
    path: './test/path.js',
  };

  const tests = [test, test];
  await scheduler.scheduleTests(tests, {isInterrupted: jest.fn()});

  expect(mockSerialRunner.runTests).toHaveBeenCalled();
  expect(mockSerialRunner.runTests.mock.calls[0][5].serial).toBeTruthy();
});

test('reports a failed test file with a plain copy of an error from another realm', async () => {
  const scheduler = await createTestScheduler(makeGlobalConfig(), {});
  const reporter = {onTestFileResult: jest.fn()};
  scheduler.addReporter(reporter);
  const test = {
    context: {
      config: makeProjectConfig({
        moduleFileExtensions: ['.js'],
        rootDir: './',
        runner: 'jest-runner-serial',
        transform: [],
      }),
      hasteFS: {
        matchFiles: jest.fn(() => []),
      },
    },
    path: './test/path.js',
  };
  const error = runInNewContext(
    `Object.assign(
      new AggregateError([new Error('nested')], 'thrown while loading', {
        cause: new Error('missing dependency'),
      }),
      {code: 'ERR_LOAD'},
    )`,
  );

  await scheduler.scheduleTests([test], {
    isInterrupted: jest.fn(),
    isWatchMode: () => true,
    setState: jest.fn(),
  });
  await mockSerialRunner.runTests.mock.calls[0][4](test, error);

  const [, testResult] = reporter.onTestFileResult.mock.calls[0];
  const {cause, errors, ...testExecError} = testResult.testExecError;
  expect(cause).toBeInstanceOf(Error);
  expect(cause.message).toBe('missing dependency');
  expect(errors[0].message).toBe('nested');
  expect(testExecError).toStrictEqual({
    code: 'ERR_LOAD',
    message: 'thrown while loading',
    stack: error.stack,
    type: 'Error',
  });
  expect(testResult.failureMessage).toContain('thrown while loading');
});

test('reports a failed test file with an object for a thrown string', async () => {
  const scheduler = await createTestScheduler(makeGlobalConfig(), {});
  const reporter = {onTestFileResult: jest.fn()};
  scheduler.addReporter(reporter);
  const test = {
    context: {
      config: makeProjectConfig({
        moduleFileExtensions: ['.js'],
        rootDir: './',
        runner: 'jest-runner-serial',
        transform: [],
      }),
      hasteFS: {
        matchFiles: jest.fn(() => []),
      },
    },
    path: './test/path.js',
  };
  await scheduler.scheduleTests([test], {
    isInterrupted: jest.fn(),
    isWatchMode: () => true,
    setState: jest.fn(),
  });
  await mockSerialRunner.runTests.mock.calls[0][4](
    test,
    'thrown while loading',
  );

  const [, testResult] = reporter.onTestFileResult.mock.calls[0];
  expect(testResult.testExecError).toStrictEqual({
    message: 'thrown while loading',
    stack: '',
    type: 'Error',
  });
});

test('bail interrupts watch mode without exiting', async () => {
  const scheduler = await createTestScheduler(makeGlobalConfig({bail: 2}), {});
  const test = {
    context: {
      config: makeProjectConfig({
        moduleFileExtensions: ['.js'],
        rootDir: './',
        runner: 'jest-runner-serial',
        transform: [],
      }),
      hasteFS: {
        matchFiles: jest.fn(() => []),
      },
    },
    path: './test/path.js',
  };

  const watcher = new TestWatcher({isWatchMode: true});
  mockSerialRunner.runTests.mockImplementationOnce(
    (_tests, _watcher, _onStart, onResult) =>
      onResult(test, {
        numFailingTests: 2,
        snapshot: {},
        testResults: [{}],
      }),
  );

  const result = await scheduler.scheduleTests([test], watcher);

  expect(result.wasInterrupted).toBe(true);
  expect(spyRunGlobalHook).not.toHaveBeenCalled();
  expect(exit).not.toHaveBeenCalled();
});

test('skips the remaining runners after bailing', async () => {
  const scheduler = await createTestScheduler(makeGlobalConfig({bail: 1}), {});
  const tests = ['jest-runner-serial', 'jest-runner-parallel'].map(runner => ({
    context: {
      config: makeProjectConfig({runner, transform: []}),
      hasteFS: {matchFiles: jest.fn(() => [])},
    },
    path: `./test/${runner}.js`,
  }));
  // Either runner can finish loading first.
  const runTests = jest.fn(([test], _watcher, _onStart, onResult) =>
    onResult(test, {numFailingTests: 1, snapshot: {}, testResults: [{}]}),
  );
  require('jest-runner-serial').mockReturnValueOnce({runTests});
  require('jest-runner-parallel').mockReturnValueOnce({runTests});

  const result = await scheduler.scheduleTests(
    tests,
    new TestWatcher({isWatchMode: true}),
  );

  expect(result.wasInterrupted).toBe(true);
  expect(runTests).toHaveBeenCalledTimes(1);
  expect(runTests.mock.calls[0][0]).toHaveLength(1);
});

test('returns a bailed run after the runner and file reporters, without exiting', async () => {
  const scheduler = await createTestScheduler(makeGlobalConfig({bail: 3}), {});
  const test = {
    context: {
      config: makeProjectConfig({
        runner: 'jest-runner-parallel',
        transform: [],
      }),
    },
    path: './test/path.js',
  };
  const lateTest = {...test, path: './test/late.js'};
  const watcher = new TestWatcher({isWatchMode: false});
  let reportedAsInterrupted;
  const events = [];
  scheduler.addReporter({
    onRunComplete(_testContexts, {wasInterrupted}) {
      events.push('complete');
      reportedAsInterrupted = wasInterrupted;
    },
    async onTestFileResult() {
      await setImmediate();
      events.push('result');
    },
  });
  mockParallelRunner.runTests.mockImplementationOnce(
    async (_tests, watcher, _onStart, onResult) => {
      await Promise.race([
        watcher.once('change'),
        onResult(test, {
          numFailingTests: 3,
          snapshot: {},
          testResults: [{}],
        }),
      ]);
      // Another worker can finish while the runner is shutting down.
      await onResult(lateTest, {
        numFailingTests: 0,
        snapshot: {},
        testResults: [{}],
      });
      events.push('stopped');
    },
  );

  const result = await scheduler.scheduleTests([test, lateTest], watcher);

  expect(result).toMatchObject({
    numFailedTests: 3,
    success: false,
    wasInterrupted: true,
  });
  expect(events).toEqual(['stopped', 'result', 'complete']);
  expect(reportedAsInterrupted).toBe(false);
  expect(spyRunGlobalHook).not.toHaveBeenCalled();
  expect(exit).not.toHaveBeenCalled();
});

test.each([false, true])(
  'bail stops an event-emitting runner that goes on (runTests rejects=%s)',
  async rejects => {
    const scheduler = await createTestScheduler(
      makeGlobalConfig({bail: 1}),
      {},
    );
    const onTestCaseResult = jest.fn();
    scheduler.addReporter({onTestCaseResult});
    const context = {
      config: makeProjectConfig({runner: 'jest-runner-serial', transform: []}),
    };
    const listeners = new Map();
    const emit = async (name, data) => listeners.get(name)?.(data);
    const nextFileStarted = jest.fn();
    const slowFileFinishes = Promise.withResolvers();
    require('jest-runner-serial').mockReturnValueOnce({
      on(name, listener) {
        listeners.set(name, listener);
        return () => listeners.delete(name);
      },
      async runTests([failing, slow, next], watcher) {
        const testResult = {
          numFailingTests: 1,
          snapshot: {},
          testResults: [{}],
        };
        await Promise.all([
          rejects &&
            watcher.once('change').then(() => {
              throw new Error('interrupted');
            }),
          emit('test-file-success', [failing, testResult]),
          slowFileFinishes.promise
            .then(() => emit('test-case-result', [slow.path, {}]))
            .then(() => emit('test-file-success', [slow, testResult]))
            .then(() => emit('test-file-start', [next]))
            .then(nextFileStarted),
        ]);
      },
      supportsEventEmitters: true,
    });

    await scheduler.scheduleTests(
      ['failing', 'slow', 'next'].map(name => ({
        context,
        path: `./${name}.js`,
      })),
      new TestWatcher({isWatchMode: false}),
    );
    slowFileFinishes.resolve();
    await setImmediate();

    expect(nextFileStarted).not.toHaveBeenCalled();
    expect(onTestCaseResult).not.toHaveBeenCalled();
  },
);

describe('bail with an event-emitting runner', () => {
  const testResult = {numFailingTests: 1, snapshot: {}, testResults: [{}]};
  const context = {
    config: makeProjectConfig({runner: 'jest-runner-serial', transform: []}),
  };
  const tests = ['failing', 'next'].map(name => ({
    context,
    path: `./${name}.js`,
  }));
  const mockRunner = runTests => {
    const listeners = new Map();
    const emit = async (name, data) => listeners.get(name)?.(data);
    require('jest-runner-serial').mockReturnValueOnce({
      on(name, listener) {
        listeners.set(name, listener);
        return () => listeners.delete(name);
      },
      runTests: (_tests, watcher) => runTests(emit, watcher),
      supportsEventEmitters: true,
    });
    return emit;
  };

  test('holds the next file if runTests resolves while a file reporter is pending', async () => {
    const scheduler = await createTestScheduler(
      makeGlobalConfig({bail: 1}),
      {},
    );
    const fileReporter = Promise.withResolvers();
    scheduler.addReporter({onTestFileResult: () => fileReporter.promise});
    const emit = mockRunner(async emit => {
      emit('test-file-success', [tests[0], testResult]);
    });
    const nextFileStarted = jest.fn();

    const run = scheduler.scheduleTests(
      tests,
      new TestWatcher({isWatchMode: false}),
    );
    await setImmediate();
    emit('test-file-start', [tests[1]]).then(nextFileStarted);
    fileReporter.resolve();
    await run;
    await setImmediate();

    expect(nextFileStarted).not.toHaveBeenCalled();
  });

  test('rejects if a listener of the runner on the watcher throws', async () => {
    const scheduler = await createTestScheduler(
      makeGlobalConfig({bail: 1}),
      {},
    );
    const error = new Error('cannot stop');
    mockRunner((emit, watcher) => {
      watcher.on('change', () => {
        throw error;
      });
      return emit('test-file-success', [tests[0], testResult]);
    });

    await expect(
      scheduler.scheduleTests(tests, new TestWatcher({isWatchMode: false})),
    ).rejects.toBe(error);
  }, 5000);
});

test('reports test cases with the context of their own project if projects share a runner', async () => {
  const scheduler = await createTestScheduler(makeGlobalConfig(), {});
  const onTestCaseStart = jest.fn();
  const onTestCaseResult = jest.fn();
  scheduler.addReporter({onTestCaseResult, onTestCaseStart});
  const tests = ['first', 'second'].map(id => ({
    context: {
      config: makeProjectConfig({
        id,
        runner: 'jest-runner-emitting',
        transform: [],
      }),
      hasteFS: {matchFiles: jest.fn(() => [])},
    },
    path: `./${id}.js`,
  }));
  const listeners = new Map();
  const runner = {
    on(name, listener) {
      listeners.set(name, listener);
      return () => listeners.delete(name);
    },
    async runTests(tests) {
      for (const {path} of tests) {
        await listeners.get('test-case-start')([path, {}]);
        await listeners.get('test-case-result')([path, {}]);
      }
    },
    supportsEventEmitters: true,
  };
  jest.doMock('jest-runner-emitting', () => jest.fn(() => runner), {
    virtual: true,
  });

  await scheduler.scheduleTests(tests, new TestWatcher({isWatchMode: false}));

  for (const reporterMethod of [onTestCaseStart, onTestCaseResult]) {
    expect(
      reporterMethod.mock.calls.map(([{context, path}]) => [
        path,
        context.config.id,
      ]),
    ).toEqual([
      ['./first.js', 'first'],
      ['./second.js', 'second'],
    ]);
  }
});

test('reports test cases with the context of their own project if a file is in two projects', async () => {
  const scheduler = await createTestScheduler(makeGlobalConfig(), {});
  const onTestCaseStart = jest.fn();
  const onTestCaseResult = jest.fn();
  scheduler.addReporter({onTestCaseResult, onTestCaseStart});
  const tests = ['first', 'second'].map(id => ({
    context: {
      config: makeProjectConfig({
        id,
        runner: 'jest-runner-emitting-tests',
        transform: [],
      }),
      hasteFS: {matchFiles: jest.fn(() => [])},
    },
    path: './shared.js',
  }));
  const listeners = new Map();
  const runner = {
    on(name, listener) {
      listeners.set(name, listener);
      return () => listeners.delete(name);
    },
    async runTests(tests) {
      for (const test of tests) {
        await listeners.get('test-case-start')([test.path, {}, test]);
        await listeners.get('test-case-result')([test.path, {}, test]);
      }
    },
    supportsEventEmitters: true,
  };
  jest.doMock('jest-runner-emitting-tests', () => jest.fn(() => runner), {
    virtual: true,
  });

  await scheduler.scheduleTests(tests, new TestWatcher({isWatchMode: false}));

  for (const reporterMethod of [onTestCaseStart, onTestCaseResult]) {
    expect(
      reporterMethod.mock.calls.map(([{context}]) => context.config.id),
    ).toEqual(['first', 'second']);
  }
});

test('should not bail if less than `n` failures', async () => {
  const scheduler = await createTestScheduler(makeGlobalConfig({bail: 2}), {});
  const test = {
    context: {
      config: makeProjectConfig({
        moduleFileExtensions: ['.js'],
        rootDir: './',
        runner: 'jest-runner-serial',
        transform: [],
      }),
      hasteFS: {
        matchFiles: jest.fn(() => []),
      },
    },
    path: './test/path.js',
  };

  const tests = [test];
  const setState = jest.fn();
  await scheduler.scheduleTests(tests, {
    isInterrupted: jest.fn(),
    isWatchMode: () => true,
    setState,
  });
  await mockSerialRunner.runTests.mock.calls[0][3](test, {
    numFailingTests: 1,
    snapshot: {},
    testResults: [{}],
  });
  expect(setState).not.toHaveBeenCalled();
});

test('should not bail if `bail` is `undefined`', async () => {
  const scheduler = await createTestScheduler(
    makeGlobalConfig({bail: undefined}),
    {},
  );
  const test = {
    context: {
      config: makeProjectConfig({
        moduleFileExtensions: ['.js'],
        rootDir: './',
        runner: 'jest-runner-serial',
        transform: [],
      }),
      hasteFS: {
        matchFiles: jest.fn(() => []),
      },
    },
    path: './test/path.js',
  };

  const tests = [test];
  const setState = jest.fn();
  await scheduler.scheduleTests(tests, {
    isInterrupted: jest.fn(),
    isWatchMode: () => true,
    setState,
  });
  await mockSerialRunner.runTests.mock.calls[0][3](test, {
    numFailingTests: 1,
    snapshot: {},
    testResults: [{}],
  });
  expect(setState).not.toHaveBeenCalled();
});

test('should set runInBand to run in serial', async () => {
  const scheduler = await createTestScheduler(makeGlobalConfig(), {});
  const test = {
    context: {
      config: makeProjectConfig({
        moduleFileExtensions: ['.js'],
        runner: 'jest-runner-parallel',
        transform: [],
      }),
      hasteFS: {
        matchFiles: jest.fn(() => []),
      },
    },
    path: './test/path.js',
  };
  const tests = [test, test];

  spyShouldRunInBand.mockReturnValue(true);

  await scheduler.scheduleTests(tests, {isInterrupted: jest.fn()});

  expect(spyShouldRunInBand).toHaveBeenCalled();
  expect(mockParallelRunner.runTests).toHaveBeenCalled();
  expect(mockParallelRunner.runTests.mock.calls[0][5].serial).toBeTruthy();
});

test('should set runInBand to not run in serial', async () => {
  const scheduler = await createTestScheduler(makeGlobalConfig(), {});
  const test = {
    context: {
      config: makeProjectConfig({
        moduleFileExtensions: ['.js'],
        runner: 'jest-runner-parallel',
        transform: [],
      }),
      hasteFS: {
        matchFiles: jest.fn(() => []),
      },
    },
    path: './test/path.js',
  };
  const tests = [test, test];

  spyShouldRunInBand.mockReturnValue(false);

  await scheduler.scheduleTests(tests, {isInterrupted: jest.fn()});

  expect(spyShouldRunInBand).toHaveBeenCalled();
  expect(mockParallelRunner.runTests).toHaveBeenCalled();
  expect(mockParallelRunner.runTests.mock.calls[0][5].serial).toBeFalsy();
});

test('passes runnerOptions as third argument to runner constructor', async () => {
  const scheduler = await createTestScheduler(makeGlobalConfig(), {});
  const test = {
    context: {
      config: makeProjectConfig({
        moduleFileExtensions: ['.js'],
        runner: 'jest-runner-serial',
        runnerOptions: {workers: 2},
        transform: [],
      }),
      hasteFS: {
        matchFiles: jest.fn(() => []),
      },
    },
    path: './test/path.js',
  };

  await scheduler.scheduleTests([test], {isInterrupted: jest.fn()});

  const RunnerConstructor = require('jest-runner-serial');
  expect(RunnerConstructor).toHaveBeenCalledWith(
    expect.anything(),
    expect.anything(),
    {workers: 2},
  );
});

test('creates separate runner instances for same runner with different options', async () => {
  const RunnerConstructor = require('jest-runner-serial');
  RunnerConstructor.mockClear();

  const scheduler = await createTestScheduler(makeGlobalConfig(), {});
  const context1 = {
    config: makeProjectConfig({
      moduleFileExtensions: ['.js'],
      runner: 'jest-runner-serial',
      runnerOptions: {mode: 'fast'},
      transform: [],
    }),
    hasteFS: {
      matchFiles: jest.fn(() => []),
    },
  };
  const context2 = {
    config: makeProjectConfig({
      moduleFileExtensions: ['.js'],
      runner: 'jest-runner-serial',
      runnerOptions: {mode: 'slow'},
      transform: [],
    }),
    hasteFS: {
      matchFiles: jest.fn(() => []),
    },
  };
  const test1 = {
    context: context1,
    path: './test/path1.js',
  };
  const test2 = {
    context: context2,
    path: './test/path2.js',
  };

  await scheduler.scheduleTests([test1, test2], {isInterrupted: jest.fn()});

  expect(RunnerConstructor).toHaveBeenCalledTimes(2);
});

test('deduplicates runners with nested options in different key order', async () => {
  const RunnerConstructor = require('jest-runner-serial');
  RunnerConstructor.mockClear();

  const scheduler = await createTestScheduler(makeGlobalConfig(), {});
  const sharedContext = {
    config: makeProjectConfig({
      moduleFileExtensions: ['.js'],
      runner: 'jest-runner-serial',
      runnerOptions: {list: [1, 2, 3], nested: {a: 1, b: 2}},
      transform: [],
    }),
    hasteFS: {
      matchFiles: jest.fn(() => []),
    },
  };
  const test1 = {
    context: sharedContext,
    path: './test/path1.js',
  };
  const test2 = {
    context: sharedContext,
    path: './test/path2.js',
  };

  await scheduler.scheduleTests([test1, test2], {isInterrupted: jest.fn()});

  // Same context = same runner, only instantiated once
  expect(RunnerConstructor).toHaveBeenCalledTimes(1);
  // Verify nested options were passed correctly
  expect(RunnerConstructor).toHaveBeenCalledWith(
    expect.anything(),
    expect.anything(),
    {list: [1, 2, 3], nested: {a: 1, b: 2}},
  );
});
