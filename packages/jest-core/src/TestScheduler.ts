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
import ReplayRunner from './ReplayRunner';
import ReporterDispatcher from './ReporterDispatcher';
import type ShardWriter from './ShardWriter';
import exitAndWait from './lib/exitAndWait';
import type {MergedShards} from './readShards';
import runGlobalHook from './runGlobalHook';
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

export type TestSchedulerContext = ReporterContext & TestRunnerContext;

export type TestSchedulerShards = {
  /** Replayed instead of running the tests. */
  mergedShards?: MergedShards;
  shardWriter?: ShardWriter;
};

export async function createTestScheduler(
  globalConfig: Config.GlobalConfig,
  context: TestSchedulerContext,
  shards: TestSchedulerShards = {},
): Promise<TestScheduler> {
  return new TestScheduler(globalConfig, context, shards);
}

class TestScheduler {
  private readonly _context: TestSchedulerContext;
  private readonly _dispatcher: ReporterDispatcher;
  private readonly _globalConfig: Config.GlobalConfig;
  private readonly _mergedShards?: MergedShards;
  private readonly _shardWriter?: ShardWriter;
  private _coverageReporter?: CoverageReporter;

  constructor(
    globalConfig: Config.GlobalConfig,
    context: TestSchedulerContext,
    {mergedShards, shardWriter}: TestSchedulerShards,
  ) {
    this._context = context;
    this._dispatcher = new ReporterDispatcher();
    this._globalConfig = globalConfig;
    this._mergedShards = mergedShards;
    this._shardWriter = shardWriter;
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
    await this._setupReporters(tests);

    const timings: Array<number> = [];
    const testContexts = new Set<TestContext>(this._mergedShards?.testContexts);
    for (const test of tests) {
      testContexts.add(test.context);
      if (test.duration) {
        timings.push(test.duration);
      }
    }

    const aggregatedResults = createAggregatedResults(tests.length);
    if (this._mergedShards) {
      aggregatedResults.startTime = this._mergedShards.startTime;
    }
    const estimatedTime = this._mergedShards
      ? 0
      : Math.ceil(
          getEstimatedTime(timings, this._globalConfig.maxWorkers) / 1000,
        );

    const runInBand =
      this._mergedShards !== undefined ||
      shouldRunInBand(tests, timings, this._globalConfig);

    const {bail} = this._globalConfig;
    let bailRun: Promise<void> | undefined;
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
    // Start the exit here so they can't move on to the next file.
    const stopAfterFailure = async () => {
      await watcher.setState({interrupted: true});
      await Promise.allSettled(pendingReports);
      if (!watcher.isWatchMode()) {
        try {
          await this._completeRun(testContexts, aggregatedResults, {
            bailed: true,
          });
        } catch (error) {
          console.error(error);
        } finally {
          await this._bail(tests);
        }
      }
    };

    const onTestFileStart = async (test: Test) => {
      if (!bailRun) {
        await trackReport(this._dispatcher.onTestFileStart(test));
      }
      // A runner can be waiting on a start reporter when another file fails.
      // In watch mode we can't exit, so reject the start to skip that file.
      if (bailRun && watcher.isWatchMode()) {
        throw new Error('Test run interrupted by --bail.');
      }
      return bailRun;
    };

    const reportResult = (test: Test, testResult: TestResult) => {
      addResult(aggregatedResults, testResult);
      return trackReport(
        this._dispatcher.onTestFileResult(test, testResult, aggregatedResults),
      );
    };

    const onResult = async (test: Test, testResult: TestResult) => {
      if (watcher.isInterrupted()) {
        return;
      }

      if (testResult.testResults.length === 0) {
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
      }
      return report;
    };

    const onFailure = async (test: Test, error: SerializableError) => {
      if (watcher.isInterrupted()) {
        return;
      }
      const testResult = buildFailureTestResult(test.path, error);
      testResult.failureMessage = formatExecError(
        testResult.testExecError,
        test.context.config,
        this._globalConfig,
        test.path,
      );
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

    const removeSnapshotFiles = async () => {
      const contextsWithSnapshotResolvers = await Promise.all(
        [...testContexts].map(
          async context =>
            [context, await buildSnapshotResolver(context.config)] as const,
        ),
      );

      return new Map(
        contextsWithSnapshotResolvers.map(([context, snapshotResolver]) => [
          context,
          cleanupSnapshots(
            context.hasteFS,
            this._globalConfig.updateSnapshot,
            snapshotResolver,
            context.config.testPathIgnorePatterns,
          ).filesRemovedList,
        ]),
      );
    };

    const updateSnapshotState = async () => {
      const filesRemovedByContext =
        this._mergedShards?.removedSnapshotFiles ??
        (await removeSnapshotFiles());

      for (const [context, filesRemoved] of filesRemovedByContext) {
        this._shardWriter?.saveRemovedSnapshotFiles(context, filesRemoved);
        aggregatedResults.snapshot.filesRemoved += filesRemoved.length;
        aggregatedResults.snapshot.filesRemovedList = [
          ...(aggregatedResults.snapshot.filesRemovedList || []),
          ...filesRemoved,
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
      if (this._mergedShards) {
        const {contexts, events} = this._mergedShards;
        await new ReplayRunner(contexts, tests, events).runTests({
          onTestCaseResult: (test, result) =>
            this._dispatcher.onTestCaseResult(test, result),
          onTestCaseStart: (test, info) =>
            this._dispatcher.onTestCaseStart(test, info),
          onTestFileResult: (test, testResult) => {
            addResult(aggregatedResults, testResult);
            return this._dispatcher.onTestFileResult(
              test,
              testResult,
              aggregatedResults,
            );
          },
          onTestFileStart,
        });
      }

      const contextsToRun = this._mergedShards ? [] : [...testContexts];
      await Promise.all(
        contextsToRun.map(async context => {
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
              const unsubscribes = [
                testRunner.on('test-file-start', ([test]) =>
                  onTestFileStart(test),
                ),
                testRunner.on('test-file-success', ([test, testResult]) =>
                  onResult(test, testResult),
                ),
                testRunner.on('test-file-failure', ([test, error]) =>
                  onFailure(test, error),
                ),
                testRunner.on(
                  'test-case-start',
                  ([testPath, testCaseStartInfo]) => {
                    const test: Test = {context, path: testPath};
                    this._dispatcher.onTestCaseStart(test, testCaseStartInfo);
                  },
                ),
                testRunner.on(
                  'test-case-result',
                  ([testPath, testCaseResult]) => {
                    const test: Test = {context, path: testPath};
                    this._dispatcher.onTestCaseResult(test, testCaseResult);
                  },
                ),
              ];

              await testRunner.runTests(tests, watcher, testRunnerOptions);

              for (const sub of unsubscribes) sub();
            } else {
              await testRunner.runTests(
                tests,
                watcher,
                onTestFileStart,
                onResult,
                onFailure,
                testRunnerOptions,
              );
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
    }

    await updateSnapshotState();
    aggregatedResults.wasInterrupted = watcher.isInterrupted();
    await this._completeRun(testContexts, aggregatedResults, {bailed: false});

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

  private async _completeRun(
    testContexts: Set<TestContext>,
    aggregatedResults: AggregatedResult,
    {bailed}: {bailed: boolean},
  ): Promise<void> {
    if (this._coverageReporter) {
      // The dispatcher adds the untested files, which only the merge can know.
      this._shardWriter?.saveCoverage(
        this._coverageReporter.unstable_getRawCoverage(),
      );
    }
    await this._dispatcher.onRunComplete(testContexts, aggregatedResults);
    this._shardWriter?.end({
      bailed,
      duration: Date.now() - aggregatedResults.startTime,
    });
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
    if (this._shardWriter) {
      // First, because the other reporters can change the results.
      this.addReporter(this._shardWriter);
    }

    if (this._mergedShards && !this._mergedShards.hasResults) {
      this._addCoverageReporter();
      return;
    }

    const {collectCoverage: coverage, notify} = this._globalConfig;
    const verbose =
      this._globalConfig.verbose || tests.some(t => t.context.config.verbose);
    const reporters = this._globalConfig.reporters || [
      [detectAgent() ? 'agent' : 'default', {}],
    ];
    let summaryOptions: SummaryReporterOptions | null = null;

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
          await this._addCustomReporter(reporter, options);
      }
    }

    if (notify) {
      this.addReporter(new NotifyReporter(this._globalConfig, this._context));
    }

    if (coverage) {
      this._addCoverageReporter();
    }

    if (summaryOptions != null) {
      this.addReporter(
        new SummaryReporter(
          this._globalConfig,
          summaryOptions,
          this._mergedShards?.summary,
        ),
      );
    }
  }

  private _addCoverageReporter() {
    this._coverageReporter = new CoverageReporter(
      this._globalConfig,
      this._context,
    );
    this._shardWriter?.setCoverageReporter(this._coverageReporter);
    const savedCoverage = this._mergedShards?.coverage ?? [];
    for (const coverage of savedCoverage) {
      this._coverageReporter.unstable_addRawCoverage(coverage);
    }
    this.addReporter(this._coverageReporter);
  }

  private async _addCustomReporter(
    reporter: string,
    options: Record<string, unknown>,
  ) {
    try {
      const Reporter =
        await requireOrImportModule<ReporterConstructor>(reporter);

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

  private async _bail(allTests: Array<Test>): Promise<never> {
    if (allTests.length > 0) {
      performance.mark('jest/globalTeardown:start');
      await runGlobalHook({
        allTests,
        globalConfig: this._globalConfig,
        moduleName: 'globalTeardown',
      });
      performance.mark('jest/globalTeardown:end');
    }

    let exitCode = this._globalConfig.testFailureExitCode;
    try {
      await this._shardWriter?.commit();
    } catch (error) {
      console.error(error);
      exitCode ||= 1;
    }
    return exitAndWait(exitCode);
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
