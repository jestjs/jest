/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import stableStringify from 'fast-json-stable-stringify';
import type {
  SerializableError,
  Test,
  TestCaseResult,
  TestContext,
  TestResult,
} from '@jest/test-result';
import {createScriptTransformer} from '@jest/transform';
import type {Circus, Config} from '@jest/types';
import type {JestTestRunner, TestRunnerContext} from 'jest-runner';
import {invariant} from 'jest-util';
import type {TestWatcher} from 'jest-watcher';

// The promises of the file listeners go to the runner, which might not wait for
// them. Nothing waits for the test case listeners.
type TestEventListeners = {
  onTestCaseResult: (test: Test, testCaseResult: TestCaseResult) => void;
  onTestCaseStart: (
    test: Test,
    testCaseStartInfo: Circus.TestCaseStartInfo,
  ) => void;
  onTestFileFailure: (test: Test, error: SerializableError) => Promise<void>;
  onTestFileResult: (test: Test, testResult: TestResult) => Promise<void>;
  onTestFileStart: (test: Test) => Promise<void>;
};

type TestEventSourceOptions = {
  bail: {
    /** Whether enough tests failed, also in watch mode. */
    isRequested: () => boolean;
    /** Resolves when the reporters finished a bailed run, never in watch mode. */
    reported: Promise<void>;
  };
  serial: boolean;
  watcher: TestWatcher;
};

/** Where the scheduler gets the events and results of the tests from. */
export interface TestEventSource {
  /**
   * Rejects if the tests could not be run. After an interrupt, errors from
   * running tests are ignored. After a bail, it can resolve while tests are
   * still running, so the listeners can be called later.
   */
  run(
    tests: Array<Test>,
    listeners: TestEventListeners,
    options: TestEventSourceOptions,
  ): Promise<void>;
}

type TestRunnerConstructor = new (
  globalConfig: Config.GlobalConfig,
  testRunnerContext: TestRunnerContext,
  options?: Record<string, unknown>,
) => JestTestRunner;

/** Runs the tests with the runners of their projects. */
export default class TestRunnerEvents implements TestEventSource {
  private readonly _context: TestRunnerContext;
  private readonly _globalConfig: Config.GlobalConfig;

  constructor(globalConfig: Config.GlobalConfig, context: TestRunnerContext) {
    this._context = context;
    this._globalConfig = globalConfig;
  }

  async run(
    tests: Array<Test>,
    listeners: TestEventListeners,
    {bail, serial, watcher}: TestEventSourceOptions,
  ): Promise<void> {
    const isBailing = () => bail.isRequested() && !watcher.isWatchMode();

    // The runner might not await the callback, and an unhandled rejection would
    // end the process during the global teardown.
    const rejectAfterBail = (callback: Promise<void>): Promise<void> => {
      const result = callback.catch(error => {
        if (isBailing()) {
          void Promise.allSettled([result]);
        }
        throw error;
      });
      return result;
    };

    // The emitter wraps the promise of a listener, so a rejection could still
    // be unhandled.
    const holdAfterBail = (callback: Promise<void>): Promise<void> =>
      callback.catch(error => {
        if (isBailing()) {
          return Promise.withResolvers<void>().promise;
        }
        throw error;
      });

    const testRunners: Record<string, JestTestRunner> = Object.create(null);
    const contextsByTestRunner = new WeakMap<JestTestRunner, TestContext>();
    const testContexts = new Set(tests.map(test => test.context));

    await Promise.all(
      [...testContexts].map(async context => {
        const {config} = context;
        const runnerKey = `${config.runner}\0${stableRunnerOptionsKey(config.runnerOptions)}`;
        if (testRunners[runnerKey]) {
          return;
        }

        const transformer = await createScriptTransformer(config);
        const Runner: TestRunnerConstructor =
          await transformer.requireAndTranspileModule(config.runner);
        const runner = new Runner(
          this._globalConfig,
          {
            changedFiles: this._context.changedFiles,
            sourcesRelatedToTestsInChangedFiles:
              this._context.sourcesRelatedToTestsInChangedFiles,
          },
          config.runnerOptions,
        );
        testRunners[runnerKey] = runner;
        contextsByTestRunner.set(runner, context);
      }),
    );

    const testsByRunner = this._partitionTests(testRunners, tests);

    if (!testsByRunner) {
      return;
    }

    try {
      for (const [runner, testRunner] of Object.entries(testRunners)) {
        const context = contextsByTestRunner.get(testRunner);

        invariant(context);

        const tests = testsByRunner[runner];

        const testRunnerOptions = {
          serial: serial || Boolean(testRunner.isSerial),
        };

        if (testRunner.supportsEventEmitters) {
          const contextsByPath = new Map(
            tests.map(test => [test.path, test.context]),
          );
          const createTest = (path: string, test?: Test): Test => ({
            context: test?.context ?? contextsByPath.get(path) ?? context,
            path,
          });
          const unsubscribes = [
            testRunner.on('test-file-start', ([test]) =>
              holdAfterBail(listeners.onTestFileStart(test)),
            ),
            testRunner.on('test-file-success', ([test, testResult]) =>
              holdAfterBail(listeners.onTestFileResult(test, testResult)),
            ),
            testRunner.on('test-file-failure', ([test, error]) =>
              holdAfterBail(listeners.onTestFileFailure(test, error)),
            ),
            testRunner.on(
              'test-case-start',
              ([testPath, testCaseStartInfo, test]) =>
                listeners.onTestCaseStart(
                  createTest(testPath, test),
                  testCaseStartInfo,
                ),
            ),
            testRunner.on(
              'test-case-result',
              ([testPath, testCaseResult, test]) =>
                listeners.onTestCaseResult(
                  createTest(testPath, test),
                  testCaseResult,
                ),
            ),
          ];

          await Promise.race([
            testRunner.runTests(tests, watcher, testRunnerOptions),
            bail.reported,
          ]);

          // After a bail, a custom runner can still ask to start a file.
          if (!isBailing()) {
            for (const sub of unsubscribes) sub();
          }
        } else {
          await Promise.race([
            testRunner.runTests(
              tests,
              watcher,
              test => rejectAfterBail(listeners.onTestFileStart(test)),
              (test, testResult) =>
                rejectAfterBail(listeners.onTestFileResult(test, testResult)),
              (test, error) =>
                rejectAfterBail(listeners.onTestFileFailure(test, error)),
              testRunnerOptions,
            ),
            bail.reported,
          ]);
        }
        if (bail.isRequested()) {
          break;
        }
      }
    } catch (error) {
      if (!watcher.isInterrupted()) {
        throw error;
      }
    }
  }

  private _partitionTests(
    testRunners: Record<string, JestTestRunner>,
    tests: Array<Test>,
  ): Record<string, Array<Test>> | null {
    if (Object.keys(testRunners).length > 1) {
      return tests.reduce((testRuns, test) => {
        const {config} = test.context;
        const runnerKey = `${config.runner}\0${stableRunnerOptionsKey(config.runnerOptions)}`;
        if (!testRuns[runnerKey]) {
          testRuns[runnerKey] = [];
        }
        testRuns[runnerKey].push(test);
        return testRuns;
      }, Object.create(null));
    }
    if (tests.length > 0 && tests[0] != null) {
      // If there is only one runner, don't partition the tests.
      const {config} = tests[0].context;
      const runnerKey = `${config.runner}\0${stableRunnerOptionsKey(config.runnerOptions)}`;
      return Object.assign(Object.create(null), {
        [runnerKey]: tests,
      });
    }
    return null;
  }
}

function stableRunnerOptionsKey(
  options: Record<string, unknown> | undefined,
): string {
  if (options == null || Object.keys(options).length === 0) return '{}';
  return stableStringify(options);
}
