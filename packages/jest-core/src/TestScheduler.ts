/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import chalk from 'chalk';
import {GITHUB_ACTIONS} from 'ci-info';
import stableStringify from 'fast-json-stable-stringify';
import {
  AgentReporter,
  CoverageReporter,
  DefaultReporter,
  GitHubActionsReporter,
  type BaseReporter as JestReporter,
  NotifyReporter,
  type Reporter,
  type ReporterContext,
  SummaryReporter,
  type SummaryReporterOptions,
  VerboseReporter,
} from '@jest/reporters';
import {
  type AggregatedResult,
  type SerializableError,
  type Test,
  type TestContext,
  type TestResult,
  addResult,
  buildFailureTestResult,
  copyAsUnpacked,
  makeEmptyAggregatedTestResult,
} from '@jest/test-result';
import {createScriptTransformer} from '@jest/transform';
import type {Config} from '@jest/types';
import {formatExecError, separateMessageFromStack} from 'jest-message-util';
import type {JestTestRunner, TestRunnerContext} from 'jest-runner';
import {
  buildSnapshotResolver,
  cleanup as cleanupSnapshots,
} from 'jest-snapshot';
import {ErrorWithStack, invariant, requireOrImportModule} from 'jest-util';
import type {TestWatcher} from 'jest-watcher';
import ReporterDispatcher from './ReporterDispatcher';
import {shouldRunInBand} from './testSchedulerHelper';

// Env vars that indicate the process is running inside an AI coding agent.
// Based on the detection logic from the std-env package.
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

function detectAgent(): boolean {
  return AGENT_ENV_VARS.some(
    key => key in process.env && process.env[key] !== '',
  );
}

export type ReporterConstructor = new (
  globalConfig: Config.GlobalConfig,
  reporterConfig: Record<string, unknown>,
  reporterContext: ReporterContext,
) => JestReporter;

type TestRunnerConstructor = new (
  globalConfig: Config.GlobalConfig,
  testRunnerContext: TestRunnerContext,
  options?: Record<string, unknown>,
) => JestTestRunner;

const bailedSchedulers = new WeakSet<TestScheduler>();

/**
 * Whether `bail` stopped the run outside watch mode. `wasInterrupted` can't
 * tell, because a custom runner can also interrupt a run.
 */
export const hasBailed = (scheduler: TestScheduler): boolean =>
  bailedSchedulers.has(scheduler);

export type TestSchedulerContext = ReporterContext & TestRunnerContext;

export async function createTestScheduler(
  globalConfig: Config.GlobalConfig,
  context: TestSchedulerContext,
  projectConfigs: ReadonlyArray<Config.ProjectConfig> = [],
): Promise<TestScheduler> {
  return new TestScheduler(globalConfig, context, projectConfigs);
}

class TestScheduler {
  private readonly _context: TestSchedulerContext;
  private readonly _dispatcher: ReporterDispatcher;
  private readonly _globalConfig: Config.GlobalConfig;
  private readonly _projectConfigs: ReadonlyArray<Config.ProjectConfig>;

  constructor(
    globalConfig: Config.GlobalConfig,
    context: TestSchedulerContext,
    projectConfigs: ReadonlyArray<Config.ProjectConfig>,
  ) {
    this._context = context;
    this._dispatcher = new ReporterDispatcher();
    this._globalConfig = globalConfig;
    this._projectConfigs = projectConfigs;
  }

  addReporter(reporter: Reporter): void {
    this._dispatcher.register(reporter);
  }

  removeReporter(reporterConstructor: ReporterConstructor): void {
    this._dispatcher.unregister(reporterConstructor);
  }

  async scheduleTests(
    tests: Array<Test>,
    watcher: TestWatcher,
  ): Promise<AggregatedResult> {
    bailedSchedulers.delete(this);
    await this._setupReporters(tests);

    const timings: Array<number> = [];
    const testContexts = new Set<TestContext>();
    for (const test of tests) {
      testContexts.add(test.context);
      if (test.duration) {
        timings.push(test.duration);
      }
    }

    const aggregatedResults = createAggregatedResults(tests.length);
    const estimatedTime = Math.ceil(
      getEstimatedTime(timings, this._globalConfig.maxWorkers) / 1000,
    );

    const runInBand = shouldRunInBand(tests, timings, this._globalConfig);

    const {bail} = this._globalConfig;
    let bailRun: Promise<void> | undefined;
    let isBailReported = false;
    const bailed = Promise.withResolvers<void>();
    const pendingReports = new Set<Promise<void>>();
    const trackReport = async (report: Promise<void>) => {
      if (!bail) {
        return report;
      }

      pendingReports.add(report);
      try {
        await report;
      } catch (error) {
        if (!bailRun) {
          throw error;
        }
        aggregatedResults.runExecError = buildExecError(error);
        console.error(error);
      } finally {
        pendingReports.delete(report);
      }
    };

    // Custom runners can ignore the watcher and await only the file callbacks.
    // Bail here so they can't move on to the next file.
    const stopAfterFailure = async () => {
      try {
        await watcher.setState({interrupted: true});
        await Promise.allSettled(pendingReports);
        if (!watcher.isWatchMode()) {
          isBailReported = true;
          bailedSchedulers.add(this);
          await this._dispatcher.onRunComplete(testContexts, aggregatedResults);
        }
      } finally {
        // In watch mode, the runner finishes first.
        if (!watcher.isWatchMode()) {
          bailed.resolve();
        }
      }
    };

    const isBailing = () => Boolean(bailRun) && !watcher.isWatchMode();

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

    const onTestFileStart = async (test: Test) => {
      if (!bailRun) {
        await trackReport(this._dispatcher.onTestFileStart(test));
      }
      // A runner can be waiting on a start reporter when another file fails.
      if (bailRun) {
        throw new Error('Test run interrupted by --bail.');
      }
    };

    const reportResult = (test: Test, testResult: TestResult) => {
      addResult(aggregatedResults, testResult);
      return trackReport(
        this._dispatcher.onTestFileResult(test, testResult, aggregatedResults),
      );
    };

    const formatTestError = ({context, path}: Test, error: SerializableError) =>
      formatExecError(error, context.config, this._globalConfig, path);

    const onResult = async (test: Test, testResult: TestResult) => {
      if (watcher.isInterrupted()) {
        return;
      }

      const {testExecError} = testResult;
      if (testExecError) {
        testResult.failureMessage ||= formatTestError(test, testExecError);
      } else if (testResult.testResults.length === 0) {
        const message = 'Your test suite must contain at least one test.';

        return onFailure(test, {
          message,
          stack: new Error(message).stack,
        });
      }

      // Throws when the context is leaked after executing a test.
      if (testResult.leaks) {
        const message =
          `${chalk.red.bold(
            'EXPERIMENTAL FEATURE!\n',
          )}Your test suite is leaking memory. Please ensure all references are cleaned.\n` +
          '\n' +
          'There is a number of things that can leak memory:\n' +
          '  - Async operations that have not finished (e.g. fs.readFile).\n' +
          '  - Timers not properly mocked (e.g. setInterval, setTimeout).\n' +
          '  - Keeping references to the global scope.';

        return onFailure(test, {
          message,
          stack: new Error(message).stack,
        });
      }

      const report = reportResult(test, testResult);
      if (bail && aggregatedResults.numFailedTests >= bail) {
        bailRun ??= stopAfterFailure();
        await bailRun;
        // The runner might not wait for the start of the next file.
        if (!watcher.isWatchMode()) {
          throw new Error('Test run interrupted by --bail.');
        }
      }
      return report;
    };

    const onFailure = async (test: Test, error: SerializableError) => {
      // The runner can report the rejection of another callback as a failure.
      if (isBailReported) {
        throw new Error('Test run interrupted by --bail.');
      }
      if (watcher.isInterrupted()) {
        return;
      }
      const testResult = buildFailureTestResult(test.path, error);
      testResult.failureMessage = formatTestError(test, error);
      // In band the error comes from the test file's vm context, and keeping it
      // in the results would keep that context alive for the rest of the run.
      if (typeof error === 'object' && error !== null) {
        testResult.testExecError = {
          ...copyAsUnpacked(getNestedErrors(error)),
          code: error.code,
          message: error.message,
          stack: error.stack,
          type: error.type ?? 'Error',
        };
      } else if (typeof error === 'string') {
        testResult.testExecError = {
          ...separateMessageFromStack(error),
          type: 'Error',
        };
      }
      return reportResult(test, testResult);
    };

    const updateSnapshotState = async () => {
      const contextsWithSnapshotResolvers = await Promise.all(
        [...testContexts].map(
          async context =>
            [context, await buildSnapshotResolver(context.config)] as const,
        ),
      );

      for (const [context, snapshotResolver] of contextsWithSnapshotResolvers) {
        const status = cleanupSnapshots(
          context.hasteFS,
          this._globalConfig.updateSnapshot,
          snapshotResolver,
          context.config.testPathIgnorePatterns,
        );

        aggregatedResults.snapshot.filesRemoved += status.filesRemoved;
        aggregatedResults.snapshot.filesRemovedList = [
          ...(aggregatedResults.snapshot.filesRemovedList || []),
          ...status.filesRemovedList,
        ];
      }
      const updateAll = this._globalConfig.updateSnapshot === 'all';
      aggregatedResults.snapshot.didUpdate = updateAll;
      aggregatedResults.snapshot.failure = !!(
        !updateAll &&
        (aggregatedResults.snapshot.unchecked ||
          aggregatedResults.snapshot.unmatched ||
          aggregatedResults.snapshot.filesRemoved)
      );
    };

    await this._dispatcher.onRunStart(aggregatedResults, {
      estimatedTime,
      showStatus: !runInBand,
    });

    const testRunners: Record<string, JestTestRunner> = Object.create(null);
    const contextsByTestRunner = new WeakMap<JestTestRunner, TestContext>();

    try {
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

      if (testsByRunner) {
        try {
          for (const [runner, testRunner] of Object.entries(testRunners)) {
            const context = contextsByTestRunner.get(testRunner);

            invariant(context);

            const tests = testsByRunner[runner];

            const testRunnerOptions = {
              serial: runInBand || Boolean(testRunner.isSerial),
            };

            if (testRunner.supportsEventEmitters) {
              const contextsByPath = new Map(
                tests.map(test => [test.path, test.context]),
              );
              const createTest = (path: string): Test => ({
                context: contextsByPath.get(path) ?? context,
                path,
              });
              const unsubscribes = [
                testRunner.on('test-file-start', ([test]) =>
                  holdAfterBail(onTestFileStart(test)),
                ),
                testRunner.on('test-file-success', ([test, testResult]) =>
                  holdAfterBail(onResult(test, testResult)),
                ),
                testRunner.on('test-file-failure', ([test, error]) =>
                  holdAfterBail(onFailure(test, error)),
                ),
                testRunner.on(
                  'test-case-start',
                  ([testPath, testCaseStartInfo]) => {
                    if (isBailReported) {
                      return;
                    }
                    this._dispatcher.onTestCaseStart(
                      createTest(testPath),
                      testCaseStartInfo,
                    );
                  },
                ),
                testRunner.on(
                  'test-case-result',
                  ([testPath, testCaseResult]) => {
                    if (isBailReported) {
                      return;
                    }
                    this._dispatcher.onTestCaseResult(
                      createTest(testPath),
                      testCaseResult,
                    );
                  },
                ),
              ];

              await Promise.race([
                testRunner.runTests(tests, watcher, testRunnerOptions),
                bailed.promise,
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
                  test => rejectAfterBail(onTestFileStart(test)),
                  (test, testResult) =>
                    rejectAfterBail(onResult(test, testResult)),
                  (test, error) => rejectAfterBail(onFailure(test, error)),
                  testRunnerOptions,
                ),
                bailed.promise,
              ]);
            }
            if (bailRun) {
              break;
            }
          }
        } catch (error) {
          if (!watcher.isInterrupted()) {
            throw error;
          }
        }
      }
    } catch (error) {
      aggregatedResults.runExecError = buildExecError(error);
      await this._dispatcher.onRunComplete(testContexts, aggregatedResults);
      throw error;
    }

    if (bailRun) {
      // The runner can finish shutting down before the file reporters finish.
      await bailRun;
      if (!watcher.isWatchMode()) {
        // Set after `onRunComplete`, because the summary of a bailed run
        // doesn't say that the run was interrupted.
        aggregatedResults.wasInterrupted = true;
        return aggregatedResults;
      }
    }

    await updateSnapshotState();
    aggregatedResults.wasInterrupted = watcher.isInterrupted();
    await this._dispatcher.onRunComplete(testContexts, aggregatedResults);

    const anyTestFailures = !(
      aggregatedResults.numFailedTests === 0 &&
      aggregatedResults.numRuntimeErrorTestSuites === 0
    );
    const anyReporterErrors = this._dispatcher.hasErrors();

    aggregatedResults.success = !(
      anyTestFailures ||
      anyReporterErrors ||
      aggregatedResults.snapshot.failure
    );

    return aggregatedResults;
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

  async _setupReporters(tests: Array<Test>) {
    const {collectCoverage: coverage, notify} = this._globalConfig;
    const verbose =
      this._globalConfig.verbose || tests.some(t => t.context.config.verbose);
    const reporters = this._globalConfig.reporters || [
      [detectAgent() ? 'agent' : 'default', {}],
    ];
    let summaryOptions: SummaryReporterOptions | null = null;
    let transformer: ReturnType<typeof createScriptTransformer> | undefined;
    const projectConfig =
      this._projectConfigs.find(
        ({rootDir}) => rootDir === this._globalConfig.rootDir,
      ) ?? this._projectConfigs.at(0);
    const getTransformer = () =>
      projectConfig && projectConfig.transform.length > 0
        ? (transformer ??= createScriptTransformer(projectConfig))
        : undefined;

    for (const [reporter, options] of reporters) {
      switch (reporter) {
        case 'agent':
          summaryOptions = options;
          this.addReporter(new AgentReporter(this._globalConfig));
          break;
        case 'default':
          summaryOptions = options;
          this.addReporter(
            verbose
              ? new VerboseReporter(this._globalConfig)
              : new DefaultReporter(this._globalConfig),
          );
          break;
        case 'github-actions':
          if (GITHUB_ACTIONS) {
            this.addReporter(
              new GitHubActionsReporter(this._globalConfig, options),
            );
          }
          break;
        case 'summary':
          summaryOptions = options;
          break;
        default:
          await this._addCustomReporter(reporter, options, getTransformer);
      }
    }

    if (notify) {
      this.addReporter(new NotifyReporter(this._globalConfig, this._context));
    }

    if (coverage) {
      this.addReporter(new CoverageReporter(this._globalConfig, this._context));
    }

    if (summaryOptions != null) {
      this.addReporter(new SummaryReporter(this._globalConfig, summaryOptions));
    }
  }

  private async _addCustomReporter(
    reporter: string,
    options: Record<string, unknown>,
    getTransformer: () =>
      ReturnType<typeof createScriptTransformer> | undefined,
  ) {
    try {
      const transformer = await getTransformer();
      const Reporter = transformer
        ? await transformer.requireAndTranspileModule<ReporterConstructor>(
            reporter,
          )
        : await requireOrImportModule<ReporterConstructor>(reporter);

      this.addReporter(
        new Reporter(this._globalConfig, options, this._context),
      );
    } catch (error: any) {
      error.message = `An error occurred while adding the reporter at path "${chalk.bold(
        reporter,
      )}".\n${error instanceof Error ? error.message : ''}`;
      throw error;
    }
  }
}

const createAggregatedResults = (numTotalTestSuites: number) => {
  const result = makeEmptyAggregatedTestResult();
  result.numTotalTestSuites = numTotalTestSuites;
  result.startTime = Date.now();
  result.success = false;
  return result;
};

const getEstimatedTime = (timings: Array<number>, workers: number) => {
  if (timings.length === 0) {
    return 0;
  }

  const max = Math.max(...timings);
  return timings.length <= workers
    ? max
    : Math.max(timings.reduce((sum, time) => sum + time) / workers, max);
};

const getNestedErrors = ({
  cause,
  errors,
}: SerializableError): Pick<SerializableError, 'cause' | 'errors'> => ({
  ...(cause !== undefined && {cause}),
  ...(errors !== undefined && {errors}),
});

const strToError = (errString: string): SerializableError => {
  const {message, stack} = separateMessageFromStack(errString);
  if (stack.length > 0) {
    return {message, stack};
  }
  const error = new ErrorWithStack(message, buildExecError);
  return {message, stack: error.stack || ''};
};

const buildExecError = (err: unknown): SerializableError => {
  if (typeof err === 'string' || err == null) {
    return strToError(err || 'Error');
  }
  const anyErr = err as any;
  if (typeof anyErr.message === 'string') {
    if (typeof anyErr.stack === 'string' && anyErr.stack.length > 0) {
      return anyErr;
    }
    return strToError(anyErr.message);
  }
  return strToError(JSON.stringify(err));
};

function stableRunnerOptionsKey(
  options: Record<string, unknown> | undefined,
): string {
  if (options == null || Object.keys(options).length === 0) return '{}';
  return stableStringify(options);
}
