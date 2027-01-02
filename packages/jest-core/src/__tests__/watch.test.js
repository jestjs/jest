/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 */

import * as path from 'path';
import chalk from 'chalk';
import {TestPathPatterns} from '@jest/pattern';
import {makeEmptyAggregatedTestResult} from '@jest/test-result';
import {JestHook, KEYS, TestWatcher} from 'jest-watcher';

const exitMock = jest.fn();
const runJestMock = jest.fn();
const watchPluginPath = `${__dirname}/__fixtures__/watchPlugin`;
const watchPlugin2Path = `${__dirname}/__fixtures__/watchPlugin2`;
let results;

jest.mock(
  '../SearchSource',
  () =>
    class {
      constructor(context) {
        this._context = context;
      }

      findMatchingTests(pattern) {
        const paths = [
          './path/to/file1-test.js',
          './path/to/file2-test.js',
        ].filter(path => path.match(pattern));

        return {
          tests: paths.map(path => ({
            context: this._context,
            duration: null,
            path,
          })),
        };
      }
    },
);

jest.doMock('chalk', () => new chalk.Instance({level: 0}));
jest.doMock('exit-x', () => exitMock);
jest.doMock(
  '../runJest',
  () =>
    function () {
      const args = [...arguments];
      const [{onComplete}] = args;
      const pendingRun = runJestMock.apply(null, args);

      if (pendingRun instanceof Promise) {
        return pendingRun.then(outcome => {
          if (outcome) {
            return outcome;
          }
          onComplete(results);
          return {kind: 'completed', results};
        });
      }

      // Call the callback
      onComplete(results);

      return Promise.resolve({kind: 'completed', results});
    },
);

jest.doMock(
  watchPluginPath,
  () =>
    class WatchPlugin1 {
      getUsageInfo() {
        return {
          key: 's',
          prompt: 'do nothing',
        };
      }
    },
  {virtual: true},
);

jest.doMock(
  watchPlugin2Path,
  () =>
    class WatchPlugin2 {
      getUsageInfo() {
        return {
          key: 'r',
          prompt: 'do something else',
        };
      }
    },
  {virtual: true},
);

const regularUpdateGlobalConfig = require('../lib/updateGlobalConfig').default;
const updateGlobalConfig = jest.fn(regularUpdateGlobalConfig);
jest.doMock('../lib/updateGlobalConfig', () => updateGlobalConfig);

const nextTick = () => new Promise(resolve => process.nextTick(resolve));

beforeAll(() => {
  jest.spyOn(process, 'on').mockImplementation(() => {});
});

afterAll(() => {
  jest.restoreAllMocks();
});

afterEach(runJestMock.mockReset);

describe('Watch mode flows', () => {
  let watch;
  let isInteractive;
  let pipe;
  let hasteMapInstances;
  let globalConfig;
  let contexts;
  let stdin;

  beforeEach(() => {
    isInteractive = true;
    jest.doMock('jest-util', () => {
      const original = jest.requireActual('jest-util');

      return {
        ...original,
        isInteractive,
        // this imports internally, so we need to check `isInteractive` manually
        preRunMessage: {
          print: function mockedPrint(stream) {
            if (isInteractive) {
              stream.write('Determining test suites to run...');
            }
          },
          remove: function mockedRemove(stream) {
            if (isInteractive) {
              original.clearLine(stream);
            }
          },
        },
      };
    });
    watch = require('../watch').default;
    const config = {
      rootDir: __dirname,
      roots: [],
      testPathIgnorePatterns: [],
      testRegex: [],
    };
    pipe = {write: jest.fn()};
    globalConfig = {
      rootDir: '',
      testPathPatterns: new TestPathPatterns([]),
      watch: true,
    };
    hasteMapInstances = [{on: () => {}}];
    contexts = [{config}];
    stdin = new MockStdin();
    results = {snapshot: {}};
  });

  afterEach(() => {
    jest.resetModules();
  });

  it('Correctly passing test path pattern', async () => {
    globalConfig.testPathPatterns = new TestPathPatterns(['test-*']);

    await watch(globalConfig, contexts, pipe, hasteMapInstances, stdin);

    expect(runJestMock.mock.calls[0][0]).toMatchObject({
      contexts,
      globalConfig,
      onComplete: expect.any(Function),
      outputStream: pipe,
      testWatcher: JSON.parse(
        JSON.stringify(new TestWatcher({isWatchMode: true})),
      ),
    });
  });

  it('Correctly passing test name pattern', async () => {
    globalConfig.testNamePattern = 'test-*';

    await watch(globalConfig, contexts, pipe, hasteMapInstances, stdin);

    expect(runJestMock.mock.calls[0][0]).toMatchObject({
      contexts,
      globalConfig,
      onComplete: expect.any(Function),
      outputStream: pipe,
      testWatcher: JSON.parse(
        JSON.stringify(new TestWatcher({isWatchMode: true})),
      ),
    });
  });

  it('exits with 1 and suggests `--watchAll` without a repository', async () => {
    exitMock.mockClear();
    const stderrWrite = jest
      .spyOn(process.stderr, 'write')
      .mockReturnValue(true);
    runJestMock.mockResolvedValue({kind: 'no-repository', message: ''});

    try {
      await watch(globalConfig, contexts, pipe, hasteMapInstances, stdin);
      await new Promise(resolve => setImmediate(resolve));

      expect(stderrWrite).toHaveBeenCalledWith(
        expect.stringContaining('please use --watchAll'),
      );
      expect(exitMock).toHaveBeenCalledTimes(1);
      expect(exitMock).toHaveBeenCalledWith(1);
    } finally {
      stderrWrite.mockRestore();
    }
  });

  it('Runs Jest once by default and shows usage', async () => {
    await watch(globalConfig, contexts, pipe, hasteMapInstances, stdin);
    expect(runJestMock.mock.calls[0][0]).toMatchObject({
      contexts,
      globalConfig,
      onComplete: expect.any(Function),
      outputStream: pipe,
      testWatcher: JSON.parse(
        JSON.stringify(new TestWatcher({isWatchMode: true})),
      ),
    });
    expect(pipe.write.mock.calls.reverse()[0]).toMatchSnapshot();
  });

  it('writes the JSON results before it shows usage', async () => {
    const stdoutWrite = jest
      .spyOn(process.stdout, 'write')
      .mockReturnValue(true);
    results = {...makeEmptyAggregatedTestResult(), numPassedTests: 3};

    try {
      await watch(
        {...globalConfig, json: true},
        contexts,
        pipe,
        hasteMapInstances,
        stdin,
      );

      expect(stdoutWrite).toHaveBeenCalledTimes(1);
      expect(JSON.parse(stdoutWrite.mock.calls[0][0])).toMatchObject({
        numPassedTests: 3,
      });
      const usageCall = pipe.write.mock.calls.findIndex(([text]) =>
        text.includes('Watch Usage'),
      );
      expect(stdoutWrite.mock.invocationCallOrder[0]).toBeLessThan(
        pipe.write.mock.invocationCallOrder[usageCall],
      );
    } finally {
      stdoutWrite.mockRestore();
    }
  });

  it('Runs Jest in a non-interactive environment not showing usage', async () => {
    jest.resetModules();
    isInteractive = false;

    watch = require('../watch').default;
    await watch(globalConfig, contexts, pipe, hasteMapInstances, stdin);
    expect(runJestMock.mock.calls[0][0]).toMatchObject({
      contexts,
      globalConfig,
      onComplete: expect.any(Function),
      outputStream: pipe,
      testWatcher: JSON.parse(
        JSON.stringify(new TestWatcher({isWatchMode: true})),
      ),
    });
    expect(pipe.write.mock.calls.reverse()[0]).toMatchSnapshot();
  });

  it('resolves relative to the package root', async () => {
    await expect(
      watch(
        {
          ...globalConfig,
          rootDir: __dirname,
          watchPlugins: [{config: {}, path: watchPluginPath}],
        },
        contexts,
        pipe,
        hasteMapInstances,
        stdin,
      ),
    ).resolves.toBeUndefined();
  });

  it('shows prompts for WatchPlugins in alphabetical order', async () => {
    await watch(
      {
        ...globalConfig,
        rootDir: __dirname,
        watchPlugins: [
          {config: {}, path: watchPluginPath},
          {config: {}, path: watchPlugin2Path},
        ],
      },
      contexts,
      pipe,
      hasteMapInstances,
      stdin,
    );

    const pipeMockCalls = pipe.write.mock.calls;

    const determiningTestsToRun = pipeMockCalls.findIndex(
      ([c]) => c === 'Determining test suites to run...',
    );

    expect(pipeMockCalls.slice(determiningTestsToRun + 1)).toMatchSnapshot();
  });

  it('shows update snapshot prompt (without interactive)', async () => {
    results = {snapshot: {failure: true}};

    await watch(
      {
        ...globalConfig,
        rootDir: __dirname,
        watchPlugins: [],
      },
      contexts,
      pipe,
      hasteMapInstances,
      stdin,
    );

    const pipeMockCalls = pipe.write.mock.calls;

    const determiningTestsToRun = pipeMockCalls.findIndex(
      ([c]) => c === 'Determining test suites to run...',
    );

    expect(pipeMockCalls.slice(determiningTestsToRun + 1)).toMatchSnapshot();
  });

  it('shows update snapshot prompt (with interactive)', async () => {
    results = {
      numFailedTests: 1,
      snapshot: {
        failure: true,
      },
      testPath: 'test.js',
      testResults: [
        {
          snapshot: {
            unmatched: true,
          },
          testResults: [
            {
              status: 'failed',
              title: 'test a',
            },
          ],
        },
      ],
    };

    await watch(
      {
        ...globalConfig,
        rootDir: __dirname,
        watchPlugins: [],
      },
      contexts,
      pipe,
      hasteMapInstances,
      stdin,
    );

    const pipeMockCalls = pipe.write.mock.calls;

    const determiningTestsToRun = pipeMockCalls.findIndex(
      ([c]) => c === 'Determining test suites to run...',
    );

    expect(pipeMockCalls.slice(determiningTestsToRun + 1)).toMatchSnapshot();
  });

  it('allows WatchPlugins to hook into JestHook', async () => {
    const apply = jest.fn();
    const pluginPath = `${__dirname}/__fixtures__/plugin_path_register`;
    jest.doMock(
      pluginPath,
      () =>
        class WatchPlugin {
          constructor() {
            this.apply = apply;
          }
        },
      {virtual: true},
    );

    await watch(
      {
        ...globalConfig,
        rootDir: __dirname,
        watchPlugins: [{config: {}, path: pluginPath}],
      },
      contexts,
      pipe,
      hasteMapInstances,
      stdin,
    );

    await nextTick();

    expect(apply).toHaveBeenCalled();
  });

  it('allows WatchPlugins to override eligible internal plugins', async () => {
    const run = jest.fn(() => Promise.resolve());
    const pluginPath = `${__dirname}/__fixtures__/plugin_path_override`;
    jest.doMock(
      pluginPath,
      () =>
        class WatchPlugin {
          constructor() {
            this.run = run;
          }
          getUsageInfo() {
            return {
              key: 'p',
              prompt: 'custom "P" plugin',
            };
          }
        },
      {virtual: true},
    );

    await watch(
      {
        ...globalConfig,
        rootDir: __dirname,
        watchPlugins: [{config: {}, path: pluginPath}],
      },
      contexts,
      pipe,
      hasteMapInstances,
      stdin,
    );

    await nextTick();

    expect(pipe.write.mock.calls.reverse()[0]).toMatchSnapshot();

    stdin.emit('p');
    await nextTick();

    expect(run).toHaveBeenCalled();
  });

  describe('when dealing with potential watch plugin key conflicts', () => {
    it.each`
      key    | plugin
      ${'q'} | ${'Quit'}
      ${'u'} | ${'UpdateSnapshots'}
      ${'i'} | ${'UpdateSnapshotsInteractive'}
    `(
      'forbids WatchPlugins overriding reserved internal plugins',
      async ({key}) => {
        const run = jest.fn(() => Promise.resolve());
        const pluginPath = `${__dirname}/__fixtures__/plugin_bad_override_${key}`;
        jest.doMock(
          pluginPath,
          () =>
            class OffendingWatchPlugin {
              constructor() {
                this.run = run;
              }
              getUsageInfo() {
                return {
                  key,
                  prompt: `custom "${key.toUpperCase()}" plugin`,
                };
              }
            },
          {virtual: true},
        );

        await expect(
          watch(
            {
              ...globalConfig,
              rootDir: __dirname,
              watchPlugins: [{config: {}, path: pluginPath}],
            },
            contexts,
            pipe,
            hasteMapInstances,
            stdin,
          ),
        ).rejects.toThrow(
          new RegExp(
            `Watch plugin OffendingWatchPlugin attempted to register key <${key}>,\\s+that is reserved internally for .+\\.\\s+Please change the configuration key for this plugin\\.`,
            'm',
          ),
        );
      },
    );

    // The jury's still out on 'a', 'c', 'f', 'o', 'w' and '?'…
    // See https://github.com/jestjs/jest/issues/6693
    it.each`
      key    | plugin
      ${'t'} | ${'TestNamePattern'}
      ${'p'} | ${'TestPathPattern'}
    `(
      'allows WatchPlugins to override non-reserved internal plugins',
      async ({key}) => {
        const run = jest.fn(() => Promise.resolve());
        const pluginPath = `${__dirname}/__fixtures__/plugin_valid_override_${key}`;
        jest.doMock(
          pluginPath,
          () =>
            class ValidWatchPlugin {
              constructor() {
                this.run = run;
              }
              getUsageInfo() {
                return {
                  key,
                  prompt: `custom "${key.toUpperCase()}" plugin`,
                };
              }
            },
          {virtual: true},
        );

        await expect(
          watch(
            {
              ...globalConfig,
              rootDir: __dirname,
              watchPlugins: [{config: {}, path: pluginPath}],
            },
            contexts,
            pipe,
            hasteMapInstances,
            stdin,
          ),
        ).resolves.toBeUndefined();
      },
    );

    it('forbids third-party WatchPlugins overriding each other', async () => {
      const pluginPaths = ['Foo', 'Bar'].map(ident => {
        const run = jest.fn(() => Promise.resolve());
        const pluginPath = `${__dirname}/__fixtures__/plugin_bad_override_${ident.toLowerCase()}`;
        jest.doMock(
          pluginPath,
          () => {
            class OffendingThirdPartyWatchPlugin {
              constructor() {
                this.run = run;
              }
              getUsageInfo() {
                return {
                  key: '!',
                  prompt: `custom "!" plugin ${ident}`,
                };
              }
            }
            OffendingThirdPartyWatchPlugin.displayName = `Offending${ident}ThirdPartyWatchPlugin`;
            return OffendingThirdPartyWatchPlugin;
          },
          {virtual: true},
        );
        return pluginPath;
      });

      await expect(
        watch(
          {
            ...globalConfig,
            rootDir: __dirname,
            watchPlugins: pluginPaths.map(path => ({config: {}, path})),
          },
          contexts,
          pipe,
          hasteMapInstances,
          stdin,
        ),
      ).rejects.toThrow(
        /Watch plugins OffendingFooThirdPartyWatchPlugin and OffendingBarThirdPartyWatchPlugin both attempted to register key <!>\.\s+Please change the key configuration for one of the conflicting plugins to avoid overlap\./,
      );
    });
  });

  it('allows WatchPlugins to be configured', async () => {
    const pluginPath = `${__dirname}/__fixtures__/plugin_path_with_config`;
    jest.doMock(
      pluginPath,
      () =>
        class WatchPlugin {
          constructor({config}) {
            this._key = config.key;
            this._prompt = config.prompt;
          }
          onKey() {}
          run() {}
          getUsageInfo() {
            return {
              key: this._key || 'z',
              prompt: this._prompt || 'default prompt',
            };
          }
        },
      {virtual: true},
    );

    await watch(
      {
        ...globalConfig,
        rootDir: __dirname,
        watchPlugins: [
          {
            config: {key: 'k', prompt: 'filter with a custom prompt'},
            path: pluginPath,
          },
        ],
      },
      contexts,
      pipe,
      hasteMapInstances,
      stdin,
    );

    expect(pipe.write.mock.calls.reverse()[0]).toMatchSnapshot();
  });

  it('allows WatchPlugins to hook into file system changes', async () => {
    const onFileChange = jest.fn();
    const pluginPath = `${__dirname}/__fixtures__/plugin_path_fs_change`;
    jest.doMock(
      pluginPath,
      () =>
        class WatchPlugin {
          apply(jestHooks) {
            jestHooks.onFileChange(onFileChange);
          }
        },
      {virtual: true},
    );

    await watch(
      {
        ...globalConfig,
        rootDir: __dirname,
        watchPlugins: [{config: {}, path: pluginPath}],
      },
      contexts,
      pipe,
      hasteMapInstances,
      stdin,
    );

    expect(onFileChange).toHaveBeenCalledWith({
      projects: [
        {
          config: contexts[0].config,
          testPaths: ['./path/to/file1-test.js', './path/to/file2-test.js'],
        },
      ],
    });
  });

  it('makes watch plugin initialization errors look nice', async () => {
    const pluginPath = `${__dirname}/__fixtures__/watchPluginThrows`;

    await expect(
      watch(
        {
          ...globalConfig,
          rootDir: __dirname,
          watchPlugins: [{config: {}, path: pluginPath}],
        },
        contexts,
        pipe,
        hasteMapInstances,
        stdin,
      ),
    ).rejects.toMatchSnapshot();
  });

  it.each`
    ok     | option
    ${'✔︎'} | ${'bail'}
    ${'✖︎'} | ${'changedFilesWithAncestor'}
    ${'✔︎'} | ${'changedSince'}
    ${'✔︎'} | ${'collectCoverage'}
    ${'✔︎'} | ${'collectCoverageFrom'}
    ${'✔︎'} | ${'coverageDirectory'}
    ${'✔︎'} | ${'coverageReporters'}
    ${'✖︎'} | ${'coverageThreshold'}
    ${'✖︎'} | ${'detectLeaks'}
    ${'✖︎'} | ${'detectOpenHandles'}
    ${'✖︎'} | ${'errorOnDeprecated'}
    ${'✖︎'} | ${'expand'}
    ${'✖︎'} | ${'filter'}
    ${'✔︎'} | ${'findRelatedTests'}
    ${'✖︎'} | ${'forceExit'}
    ${'✖︎'} | ${'globalSetup'}
    ${'✖︎'} | ${'globalTeardown'}
    ${'✖︎'} | ${'json'}
    ${'✖︎'} | ${'lastCommit'}
    ${'✖︎'} | ${'listTests'}
    ${'✖︎'} | ${'logHeapUsage'}
    ${'✖︎'} | ${'maxWorkers'}
    ${'✔︎'} | ${'nonFlagArgs'}
    ${'✖︎'} | ${'noSCM'}
    ${'✖︎'} | ${'noStackTrace'}
    ${'✔︎'} | ${'notify'}
    ${'✔︎'} | ${'notifyMode'}
    ${'✖︎'} | ${'onlyChanged'}
    ${'✔︎'} | ${'onlyFailures'}
    ${'✖︎'} | ${'outputFile'}
    ${'✖︎'} | ${'passWithNoTests'}
    ${'✖︎'} | ${'projects'}
    ${'✖︎'} | ${'replname'}
    ${'✔︎'} | ${'reporters'}
    ${'✖︎'} | ${'rootDir'}
    ${'✖︎'} | ${'runTestsByPath'}
    ${'✖︎'} | ${'silent'}
    ${'✖︎'} | ${'skipFilter'}
    ${'✖︎'} | ${'testFailureExitCode'}
    ${'✔︎'} | ${'testNamePattern'}
    ${'✔︎'} | ${'testPathPatterns'}
    ${'✖︎'} | ${'testResultsProcessor'}
    ${'✔︎'} | ${'updateSnapshot'}
    ${'✖︎'} | ${'useStderr'}
    ${'✔︎'} | ${'verbose'}
    ${'✖︎'} | ${'watch'}
    ${'✖︎'} | ${'watchAll'}
    ${'✖︎'} | ${'watchman'}
    ${'✖︎'} | ${'watchPlugins'}
  `(
    'allows WatchPlugins to modify only white-listed global config keys',
    async ({ok, option}) => {
      ok = ok === '✔︎';
      const pluginPath = `${__dirname}/__fixtures__/plugin_path_config_updater_${option}`;

      const newVal = (() => {
        if (option === 'testPathPatterns') {
          return new TestPathPatterns(['a/b', 'c']);
        }

        return '__JUST_TRYING__';
      })();

      jest.doMock(
        pluginPath,
        () =>
          class WatchPlugin {
            getUsageInfo() {
              return {key: 'x', prompt: 'test option white-listing'};
            }

            run(globalConfig, updateConfigAndRun) {
              updateConfigAndRun({[option]: newVal});
              return Promise.resolve();
            }
          },
        {virtual: true},
      );

      const config = {
        ...globalConfig,
        rootDir: __dirname,
        watchPlugins: [{config: {}, path: pluginPath}],
      };

      await watch(config, contexts, pipe, hasteMapInstances, stdin);
      await nextTick();

      stdin.emit('x');
      await nextTick();

      // We need the penultimate call as Jest forces a final call to restore
      // updateSnapshot because it's not sticky after a run…?
      const lastCall = updateGlobalConfig.mock.calls.at(-2);
      // eslint-disable-next-line jest/valid-expect
      let expector = expect(lastCall[1]);
      if (!ok) {
        expector = expector.not;
      }
      expector.toHaveProperty(option, newVal);
    },
  );

  it('triggers enter on a WatchPlugin when its key is pressed', async () => {
    const run = jest.fn(() => Promise.resolve());
    const pluginPath = `${__dirname}/__fixtures__/plugin_path`;
    jest.doMock(
      pluginPath,
      () =>
        class WatchPlugin1 {
          constructor() {
            this.run = run;
          }
          getUsageInfo() {
            return {
              key: 's',
              prompt: 'do nothing',
            };
          }
        },
      {virtual: true},
    );

    await watch(
      {
        ...globalConfig,
        rootDir: __dirname,
        watchPlugins: [{config: {}, path: pluginPath}],
      },
      contexts,
      pipe,
      hasteMapInstances,
      stdin,
    );

    stdin.emit('s');

    await nextTick();

    expect(run).toHaveBeenCalled();
  });

  it('prevents Jest from handling keys when active and returns control when end is called', async () => {
    let resolveShowPrompt;
    const run = jest.fn(
      () => new Promise(resolve => (resolveShowPrompt = resolve)),
    );
    const pluginPath = `${__dirname}/__fixtures__/plugin_path_1`;
    jest.doMock(
      pluginPath,
      () =>
        class WatchPlugin1 {
          constructor() {
            this.run = run;
          }
          onKey() {}
          getUsageInfo() {
            return {
              key: 's',
              prompt: 'do nothing',
            };
          }
        },
      {virtual: true},
    );

    const showPrompt2 = jest.fn(() => Promise.resolve());
    const pluginPath2 = `${__dirname}/__fixtures__/plugin_path_2`;
    jest.doMock(
      pluginPath2,
      () =>
        class WatchPlugin1 {
          constructor() {
            this.run = showPrompt2;
          }
          onKey() {}
          getUsageInfo() {
            return {
              key: 'z',
              prompt: 'also do nothing',
            };
          }
        },
      {virtual: true},
    );

    await watch(
      {
        ...globalConfig,
        rootDir: __dirname,
        watchPlugins: [
          {config: {}, path: pluginPath},
          {config: {}, path: pluginPath2},
        ],
      },
      contexts,
      pipe,
      hasteMapInstances,
      stdin,
    );

    stdin.emit('s');
    await nextTick();
    expect(run).toHaveBeenCalled();
    stdin.emit('z');
    await nextTick();
    expect(showPrompt2).not.toHaveBeenCalled();
    await resolveShowPrompt();
    stdin.emit('z');
    expect(showPrompt2).toHaveBeenCalled();
  });

  it('Pressing "o" runs test in "only changed files" mode', async () => {
    await watch(globalConfig, contexts, pipe, hasteMapInstances, stdin);
    runJestMock.mockReset();

    stdin.emit('o');

    expect(runJestMock).toHaveBeenCalled();
    expect(runJestMock.mock.calls[0][0].globalConfig).toMatchObject({
      onlyChanged: true,
      watch: true,
      watchAll: false,
    });
  });

  it('Pressing "a" runs test in "watch all" mode', async () => {
    await watch(globalConfig, contexts, pipe, hasteMapInstances, stdin);
    runJestMock.mockReset();

    stdin.emit('a');

    expect(runJestMock).toHaveBeenCalled();
    expect(runJestMock.mock.calls[0][0].globalConfig).toMatchObject({
      onlyChanged: false,
      watch: false,
      watchAll: true,
    });
  });

  it.each(['a', 'c', 'o'])(
    'Pressing "%s" clears the related files that a WatchPlugin set',
    async key => {
      const pluginPath = `${__dirname}/__fixtures__/plugin_path_related_${key}`;
      jest.doMock(
        pluginPath,
        () =>
          class WatchPlugin {
            getUsageInfo() {
              return {key: 'x', prompt: 'run related tests'};
            }

            run(globalConfig, updateConfigAndRun) {
              updateConfigAndRun({
                findRelatedTests: true,
                mode: 'watchAll',
                nonFlagArgs: ['file1.js'],
              });
              return Promise.resolve();
            }
          },
        {virtual: true},
      );

      await watch(
        {
          ...globalConfig,
          rootDir: __dirname,
          watchPlugins: [{config: {}, path: pluginPath}],
        },
        contexts,
        pipe,
        hasteMapInstances,
        stdin,
      );
      await nextTick();

      stdin.emit('x');
      await nextTick();
      expect(runJestMock.mock.lastCall[0].globalConfig).toMatchObject({
        findRelatedTests: true,
        nonFlagArgs: ['file1.js'],
      });
      runJestMock.mockClear();

      stdin.emit(key);

      expect(runJestMock).toHaveBeenCalledTimes(1);
      expect(runJestMock.mock.lastCall[0].globalConfig).toMatchObject({
        findRelatedTests: false,
        nonFlagArgs: [],
      });
    },
  );

  it('Pressing "ENTER" reruns the tests', async () => {
    await watch(globalConfig, contexts, pipe, hasteMapInstances, stdin);
    expect(runJestMock).toHaveBeenCalledTimes(1);
    stdin.emit(KEYS.ENTER);
    expect(runJestMock).toHaveBeenCalledTimes(2);
  });

  it('Pressing "q" stops a run that an `onTestRunComplete` hook started, then quits', async () => {
    const pluginPath = `${__dirname}/__fixtures__/plugin_path_run_from_hook`;
    let startRunFromHook;
    jest.doMock(
      pluginPath,
      () =>
        class WatchPlugin {
          apply(hooks) {
            hooks.onTestRunComplete(() => {
              const startRun = startRunFromHook;
              startRunFromHook = undefined;
              startRun?.();
            });
          }

          getUsageInfo() {
            return {key: 's', prompt: 'run the tests again after a run'};
          }

          async run(_, updateConfigAndRun) {
            startRunFromHook = updateConfigAndRun;
          }
        },
      {virtual: true},
    );
    const exit = jest.spyOn(process, 'exit').mockImplementation(() => {});

    try {
      await watch(
        {...globalConfig, watchPlugins: [{config: {}, path: pluginPath}]},
        contexts,
        pipe,
        hasteMapInstances,
        stdin,
      );
      stdin.emit('s');
      await nextTick();

      const runFromHook = Promise.withResolvers();
      runJestMock
        .mockImplementationOnce(() => {})
        .mockImplementationOnce(() => runFromHook.promise);
      stdin.emit(KEYS.ENTER);
      expect(runJestMock).toHaveBeenCalledTimes(3);

      stdin.emit('q');
      expect(runJestMock.mock.calls[2][0].testWatcher.isInterrupted()).toBe(
        true,
      );
      expect(exit).not.toHaveBeenCalled();

      runFromHook.resolve();
      await nextTick();
      await nextTick();
      stdin.emit('q');
      expect(exit).toHaveBeenCalledWith(0);
    } finally {
      exit.mockRestore();
    }
  });

  describe('a file change during a run', () => {
    let emitChange;
    let failRun;
    let finishRun;

    beforeEach(() => {
      contexts = [
        {
          config: {
            ...contexts[0].config,
            haste: {},
            moduleDirectories: ['node_modules'],
            moduleFileExtensions: ['js'],
          },
        },
      ];
      hasteMapInstances = [
        {
          on: (event, listener) => {
            if (event === 'change') {
              emitChange = (filePath, hasteFS) =>
                listener({
                  eventsQueue: [{filePath}],
                  hasteFS,
                  moduleMap: {},
                });
            }
          },
        },
      ];
      const run = Promise.withResolvers();
      finishRun = run.resolve;
      failRun = run.reject;
      runJestMock.mockImplementationOnce(() => run.promise);
    });

    const waitForRuns = async () => {
      for (let i = 0; i < 10; i++) {
        await nextTick();
      }
    };

    it('reruns the tests once that run ends', async () => {
      await watch(globalConfig, contexts, pipe, hasteMapInstances, stdin);
      expect(runJestMock).toHaveBeenCalledTimes(1);

      const latestHasteFS = {};
      emitChange(path.join(__dirname, 'file1-test.js'), {});
      emitChange(path.join(__dirname, 'file2-test.js'), latestHasteFS);
      expect(runJestMock).toHaveBeenCalledTimes(1);

      finishRun();
      await nextTick();
      await nextTick();
      expect(runJestMock).toHaveBeenCalledTimes(2);
      expect(runJestMock.mock.calls[1][0].contexts[0].hasteFS).toBe(
        latestHasteFS,
      );
    });

    it('runs the tests once when several projects report the same change', async () => {
      const changeListeners = [];
      const createHasteMapInstance = () => ({
        on: (event, listener) => {
          if (event === 'change') {
            changeListeners.push(listener);
          }
        },
      });
      const change = {
        eventsQueue: [{filePath: path.join(__dirname, 'file1-test.js')}],
        hasteFS: {},
        moduleMap: {},
      };
      await watch(
        globalConfig,
        [contexts[0], contexts[0]],
        pipe,
        [createHasteMapInstance(), createHasteMapInstance()],
        stdin,
      );
      finishRun();
      await waitForRuns();
      runJestMock.mockClear();

      jest.useFakeTimers({doNotFake: ['nextTick']});
      try {
        changeListeners[0](change);
        jest.advanceTimersByTime(30);
        changeListeners[1](change);
        jest.runAllTimers();
        await waitForRuns();
      } finally {
        jest.useRealTimers();
      }

      expect(runJestMock).toHaveBeenCalledTimes(1);
    });

    it('updates every project that shares a haste map', async () => {
      const createHasteMapInstance = () => ({on: jest.fn()});
      const shared = createHasteMapInstance();
      const other = createHasteMapInstance();
      const projects = [contexts[0], contexts[0], contexts[0]].map(
        (context, index) => ({
          ...context,
          config: {...context.config, id: String(index)},
        }),
      );
      const otherProject = projects[1];
      await watch(globalConfig, projects, pipe, [shared, other, shared], stdin);
      expect(shared.on).toHaveBeenCalledTimes(1);
      expect(other.on).toHaveBeenCalledTimes(1);

      const change = {
        eventsQueue: [{filePath: path.join(__dirname, 'file1-test.js')}],
        hasteFS: {},
        moduleMap: {},
      };
      shared.on.mock.calls[0][1](change);

      expect(projects.map(({config}) => config.id)).toEqual(['0', '1', '2']);
      expect(projects[0].hasteFS).toBe(change.hasteFS);
      expect(projects[1]).toBe(otherProject);
      expect(projects[2].hasteFS).toBe(change.hasteFS);
    });

    it('runs right after a change when all projects share a haste map', async () => {
      const shared = {on: jest.fn()};
      await watch(
        globalConfig,
        [{...contexts[0]}, {...contexts[0]}],
        pipe,
        [shared, shared],
        stdin,
      );
      finishRun();
      await waitForRuns();
      runJestMock.mockClear();

      shared.on.mock.calls[0][1]({
        eventsQueue: [{filePath: path.join(__dirname, 'file1-test.js')}],
        hasteFS: {},
        moduleMap: {},
      });

      expect(runJestMock).toHaveBeenCalledTimes(1);
    });

    it('does not rerun the tests when nothing changed during that run', async () => {
      await watch(globalConfig, contexts, pipe, hasteMapInstances, stdin);
      finishRun();
      await nextTick();
      await nextTick();
      expect(runJestMock).toHaveBeenCalledTimes(1);
    });

    it('stops rerunning the tests when every run changes a file', async () => {
      const changeFile = () =>
        emitChange(path.join(__dirname, 'generated.json'), {});
      const message =
        '\nFiles changed during the last run. Press Enter to run the tests again.\n';
      const countMessages = () =>
        pipe.write.mock.calls.filter(([text]) => text === message).length;

      await watch(globalConfig, contexts, pipe, hasteMapInstances, stdin);
      runJestMock.mockImplementation(changeFile);
      changeFile();
      expect(countMessages()).toBe(0);
      finishRun();
      await waitForRuns();
      expect(runJestMock).toHaveBeenCalledTimes(3);
      // Only the last run skips a change, so the message is shown once
      expect(countMessages()).toBe(1);
      expect(pipe.write).toHaveBeenLastCalledWith(message);

      // A change between two runs starts a run and resets the limit
      changeFile();
      await waitForRuns();
      expect(runJestMock).toHaveBeenCalledTimes(6);
      expect(countMessages()).toBe(2);

      // So does a key press
      stdin.emit(KEYS.ENTER);
      await waitForRuns();
      expect(runJestMock).toHaveBeenCalledTimes(9);
      expect(countMessages()).toBe(3);
    });

    it.each([
      ['Enter', KEYS.ENTER],
      ['a watch plugin key', 'p'],
    ])(
      'does not rerun the tests when that run is interrupted with %s',
      async (_, key) => {
        await watch(globalConfig, contexts, pipe, hasteMapInstances, stdin);
        emitChange(path.join(__dirname, 'file1-test.js'), {});
        stdin.emit(key);
        expect(runJestMock.mock.calls[0][0].testWatcher.isInterrupted()).toBe(
          true,
        );

        finishRun();
        await waitForRuns();
        expect(runJestMock).toHaveBeenCalledTimes(1);

        emitChange(path.join(__dirname, 'file1-test.js'), {});
        await waitForRuns();
        expect(runJestMock).toHaveBeenCalledTimes(2);
      },
    );

    describe('that throws', () => {
      let consoleErrorSpy;

      beforeEach(() => {
        consoleErrorSpy = jest
          .spyOn(console, 'error')
          .mockImplementation(() => {});
      });

      afterEach(() => {
        consoleErrorSpy.mockRestore();
      });

      it('reruns the tests once that run ends', async () => {
        await watch(globalConfig, contexts, pipe, hasteMapInstances, stdin);
        emitChange(path.join(__dirname, 'file1-test.js'), {});
        failRun(new Error('globalSetup failed'));
        await waitForRuns();
        expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
        expect(runJestMock).toHaveBeenCalledTimes(2);
      });

      it('runs the tests on the next file change', async () => {
        await watch(globalConfig, contexts, pipe, hasteMapInstances, stdin);
        failRun(new Error('globalSetup failed'));
        await waitForRuns();
        expect(runJestMock).toHaveBeenCalledTimes(1);

        emitChange(path.join(__dirname, 'file1-test.js'), {});
        await waitForRuns();
        expect(runJestMock).toHaveBeenCalledTimes(2);
      });
    });
  });

  it('Pressing "t" reruns the tests in "test name pattern" mode', async () => {
    const hooks = new JestHook();

    await watch(globalConfig, contexts, pipe, hasteMapInstances, stdin, hooks);
    runJestMock.mockReset();

    stdin.emit('t');
    for (const key of ['t', 'e', 's', 't']) stdin.emit(key);
    stdin.emit(KEYS.ENTER);
    await nextTick();

    expect(runJestMock.mock.calls[0][0].globalConfig).toMatchObject({
      testNamePattern: 'test',
      watch: true,
      watchAll: false,
    });
  });

  it('Pressing "p" reruns the tests in "filename pattern" mode', async () => {
    const hooks = new JestHook();

    await watch(globalConfig, contexts, pipe, hasteMapInstances, stdin, hooks);
    runJestMock.mockReset();

    stdin.emit('p');
    for (const key of ['f', 'i', 'l', 'e']) stdin.emit(key);
    stdin.emit(KEYS.ENTER);
    await nextTick();

    expect(runJestMock.mock.calls[0][0].globalConfig).toMatchObject({
      testPathPatterns: {patterns: ['file']},
      watch: true,
      watchAll: false,
    });
  });

  it('Can combine "p" and "t" filters', async () => {
    const hooks = new JestHook();

    await watch(globalConfig, contexts, pipe, hasteMapInstances, stdin, hooks);
    runJestMock.mockReset();

    stdin.emit('p');
    for (const key of ['f', 'i', 'l', 'e']) stdin.emit(key);
    stdin.emit(KEYS.ENTER);
    await nextTick();

    stdin.emit('t');
    for (const key of ['t', 'e', 's', 't']) stdin.emit(key);
    stdin.emit(KEYS.ENTER);
    await nextTick();

    expect(runJestMock.mock.calls[1][0].globalConfig).toMatchObject({
      testNamePattern: 'test',
      testPathPatterns: {patterns: ['file']},
      watch: true,
      watchAll: false,
    });
  });

  it('Pressing "u" reruns the tests in "update snapshot" mode', async () => {
    const hooks = new JestHook();

    globalConfig.updateSnapshot = 'new';

    await watch(globalConfig, contexts, pipe, hasteMapInstances, stdin, hooks);
    runJestMock.mockReset();

    hooks.getEmitter().onTestRunComplete({snapshot: {failure: true}});

    stdin.emit('u');
    await nextTick();

    expect(runJestMock.mock.calls[0][0].globalConfig).toMatchObject({
      updateSnapshot: 'all',
      watch: true,
      watchAll: false,
    });

    stdin.emit('a');

    await nextTick();
    // updateSnapshot is not sticky after a run.
    expect(runJestMock.mock.calls[1][0].globalConfig).toMatchObject({
      updateSnapshot: 'new',
      watch: false,
      watchAll: true,
    });

    results = {snapshot: {failure: true}};

    stdin.emit('a');
    await nextTick();

    runJestMock.mockReset();
    stdin.emit('u');
    await nextTick();

    expect(runJestMock.mock.calls[0][0].globalConfig).toMatchObject({
      updateSnapshot: 'all',
      watch: false,
      watchAll: true,
    });
  });

  it('passWithNoTest should be set to true in watch mode', async () => {
    globalConfig.passWithNoTests = false;
    await watch(globalConfig, contexts, pipe, hasteMapInstances, stdin);
    globalConfig.passWithNoTests = true;
    expect(runJestMock.mock.calls[0][0]).toMatchObject({
      globalConfig,
    });
  });

  it('replaces the line above with the usage on the w key', async () => {
    await watch(globalConfig, contexts, pipe, hasteMapInstances, stdin);
    // The usage is only hidden from the second run on.
    stdin.emit('a');
    await nextTick();
    pipe.write.mockClear();

    stdin.emit('w');

    expect(pipe.write.mock.calls).toEqual([
      ['\u001B[1A'],
      ['\u001B[J'],
      [expect.stringContaining('Watch Usage')],
    ]);
  });

  it('erases the rest of a prompt when the process exits', async () => {
    process.on.mockClear();
    await watch(globalConfig, contexts, pipe, hasteMapInstances, stdin);
    const [, onExit] = process.on.mock.calls.find(
      ([event]) => event === 'exit',
    );

    pipe.write.mockClear();
    onExit();
    expect(pipe.write).not.toHaveBeenCalled();

    stdin.emit('t');
    pipe.write.mockClear();
    onExit();
    expect(pipe.write.mock.calls).toEqual([['\u001B[1B'], ['\u001B[J']]);
  });

  it('shows the correct usage for the f key in "only failed tests" mode', async () => {
    await watch(globalConfig, contexts, pipe, hasteMapInstances, stdin);

    stdin.emit('f');
    stdin.emit('w');

    const lastWatchDisplay = pipe.write.mock.calls.reverse()[0][0];
    expect(lastWatchDisplay).toMatch('Press a to run all tests.');
    expect(lastWatchDisplay).toMatch(
      'Press f to quit "only failed tests" mode',
    );
  });
});

class MockStdin {
  constructor() {
    this._callbacks = [];
  }

  setRawMode() {}

  resume() {}

  setEncoding() {}

  on(evt, callback) {
    this._callbacks.push(callback);
  }

  emit(key) {
    for (const cb of this._callbacks) cb(key);
  }
}
