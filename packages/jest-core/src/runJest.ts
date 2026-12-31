/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import {performance} from 'node:perf_hooks';
import type {WriteStream} from 'node:tty';
import chalk from 'chalk';
import exit from 'exit-x';
import * as fs from 'graceful-fs';
import {CustomConsole} from '@jest/console';
import {VerboseReporter} from '@jest/reporters';
import {
  type AggregatedResult,
  type AssertionResult,
  type Suite,
  type Test,
  type TestContext,
  type TestResultsProcessor,
  formatTestResults,
  makeEmptyAggregatedTestResult,
} from '@jest/test-result';
import type TestSequencer from '@jest/test-sequencer';
import type {Config} from '@jest/types';
import type {ChangedFiles} from 'jest-changed-files';
import Resolver from 'jest-resolve';
import {requireOrImportModule, tryRealpath} from 'jest-util';
import {JestHook, type JestHookEmitter, type TestWatcher} from 'jest-watcher';
import type FailedTestsCache from './FailedTestsCache';
import SearchSource from './SearchSource';
import {
  type TestSchedulerContext,
  createTestScheduler,
  hasBailed,
} from './TestScheduler';
import collectNodeHandles, {
  type HandleCollectionResult,
} from './collectHandles';
import getNoTestsFoundMessage from './getNoTestsFoundMessage';
import exitAndWait from './lib/exitAndWait';
import {RunErrors, printRunError} from './lib/runErrors';
import serializeToJSON from './lib/serializeToJSON';
import runGlobalHook from './runGlobalHook';
import type {
  ChangedFilesResult,
  Filter,
  RunOutcome,
  TestRunData,
} from './types';

export const printCollectedTestTree = (
  testResults: Array<AssertionResult>,
  outputStream: NodeJS.WritableStream,
): void => {
  const annotate = (test: AssertionResult): string => {
    if (test.status === 'todo') {
      return chalk.dim(' [todo]');
    }
    if (test.status === 'pending') {
      return chalk.dim(' [skipped]');
    }
    return '';
  };
  const printSuite = (suite: Suite, indent: number): void => {
    if (suite.title) {
      outputStream.write(`${'  '.repeat(indent)}${suite.title}\n`);
    }
    for (const t of suite.tests) {
      outputStream.write(
        `${'  '.repeat(indent + 1)}${t.title}${annotate(t)}\n`,
      );
    }
    for (const child of suite.suites) {
      printSuite(child, indent + 1);
    }
  };
  const root = VerboseReporter.groupTestsBySuites(testResults);
  printSuite(root, 0);
};

const printCollectedTestSummary = (
  results: AggregatedResult,
  outputStream: NodeJS.WritableStream,
): void => {
  const testsLine = [`${chalk.bold(results.numTotalTests)} total`];
  if (results.numPassedTests > 0) {
    testsLine.push(chalk.green(`${results.numPassedTests} runnable`));
  }
  if (results.numPendingTests > 0) {
    testsLine.push(chalk.yellow(`${results.numPendingTests} skipped`));
  }
  if (results.numTodoTests > 0) {
    testsLine.push(chalk.magenta(`${results.numTodoTests} todo`));
  }

  outputStream.write(
    `\n${chalk.bold('Test suites:')} ${results.numTotalTestSuites}\n`,
  );
  outputStream.write(`${chalk.bold('Tests:')}       ${testsLine.join(', ')}\n`);

  if (results.numRuntimeErrorTestSuites > 0) {
    outputStream.write(
      chalk.bold.red(
        `\n${results.numRuntimeErrorTestSuites} test suite(s) failed to load and could not be collected.\n`,
      ),
    );
  }
};

// Human-readable (non-JSON) rendering for `--collectTests`: each file's tree,
// any file that failed to load (with its error), then the summary line.
export const printCollectedResults = (
  results: AggregatedResult,
  outputStream: NodeJS.WritableStream,
): void => {
  for (const testResult of results.testResults) {
    if (testResult.testExecError) {
      outputStream.write(
        `${chalk.red(testResult.testFilePath)}\n${
          testResult.failureMessage ?? testResult.testExecError.message
        }\n`,
      );
    } else if (testResult.testResults.length > 0) {
      outputStream.write(`${testResult.testFilePath}\n`);
      printCollectedTestTree(testResult.testResults, outputStream);
    }
  }
  printCollectedTestSummary(results, outputStream);
};

const NO_REPOSITORY_MESSAGE =
  'Jest can only find uncommitted changed files in a git or hg ' +
  'repository. If you make your project a git or hg ' +
  'repository (`git init` or `hg init`), Jest will be able ' +
  'to only run tests related to files changed since the last ' +
  'commit.';

const getTestPaths = async (
  globalConfig: Config.GlobalConfig,
  projectConfig: Config.ProjectConfig,
  source: SearchSource,
  changedFiles: ChangedFiles | undefined,
  jestHooks: JestHookEmitter,
  filter?: Filter,
) => {
  const data = await source.getTestPaths(
    globalConfig,
    projectConfig,
    changedFiles,
    filter,
  );

  if (data.tests.length === 0 && globalConfig.onlyChanged && data.noSCM) {
    // Not to stdout, which can have the list of `--listTests`.
    process.stderr.write(`${NO_REPOSITORY_MESSAGE}\n`);
  }

  const shouldTestArray = await Promise.all(
    data.tests.map(test =>
      jestHooks.shouldRunTestSuite({
        config: test.context.config,
        duration: test.duration,
        testPath: test.path,
      }),
    ),
  );

  const filteredTests = data.tests.filter((_test, i) => shouldTestArray[i]);

  return {...data, allTests: filteredTests.length, tests: filteredTests};
};

type ProcessResultOptions = Pick<
  Config.GlobalConfig,
  'json' | 'outputFile' | 'testResultsProcessor'
> & {
  collectHandles?: HandleCollectionResult;
  onComplete?: (result: AggregatedResult) => void;
  outputStream: WriteStream;
};

const processResults = async (
  runResults: AggregatedResult,
  options: ProcessResultOptions,
): Promise<AggregatedResult> => {
  const {
    outputFile,
    json: isJSON,
    onComplete,
    outputStream,
    testResultsProcessor,
    collectHandles,
  } = options;

  if (collectHandles) {
    runResults.openHandles = await collectHandles();
  } else {
    runResults.openHandles = [];
  }

  if (testResultsProcessor) {
    const processor =
      await requireOrImportModule<TestResultsProcessor>(testResultsProcessor);
    runResults = await processor(runResults);
  }
  if (isJSON) {
    const jsonString = serializeToJSON(formatTestResults(runResults));
    if (outputFile) {
      const cwd = tryRealpath(process.cwd());
      const filePath = path.resolve(cwd, outputFile);

      fs.writeFileSync(filePath, `${jsonString}\n`);
      outputStream.write(
        `Test results written to: ${path.relative(cwd, filePath)}\n`,
      );
    } else {
      process.stdout.write(`${jsonString}\n`);
    }
  }

  onComplete?.(runResults);
  return runResults;
};

const testSchedulerContext: TestSchedulerContext = {
  firstRun: true,
  previousSuccess: true,
};

export default async function runJest({
  contexts,
  globalConfig,
  outputStream,
  testWatcher,
  jestHooks = new JestHook().getEmitter(),
  startRun,
  changedFilesPromise,
  onComplete,
  failedTestsCache,
  filter,
  printError = printRunError,
}: {
  globalConfig: Config.GlobalConfig;
  contexts: Array<TestContext>;
  outputStream: WriteStream;
  testWatcher: TestWatcher;
  jestHooks?: JestHookEmitter;
  startRun: (globalConfig: Config.GlobalConfig) => void;
  changedFilesPromise?: Promise<ChangedFilesResult>;
  onComplete?: (testResults: AggregatedResult) => void;
  failedTestsCache?: FailedTestsCache;
  filter?: Filter;
  printError?: (error: unknown) => void;
}): Promise<RunOutcome> {
  const errors = new RunErrors(printError);

  // Clear cache for required modules - there might be different resolutions
  // from Jest's config loading to running the tests
  Resolver.clearDefaultResolverCache();

  const Sequencer: typeof TestSequencer = await requireOrImportModule(
    globalConfig.testSequencer,
  );
  const sequencer = new Sequencer({contexts, globalConfig});
  let allTests: Array<Test> = [];

  const changedFilesInfo = await changedFilesPromise;
  if (changedFilesInfo && 'kind' in changedFilesInfo) {
    return changedFilesInfo;
  }

  if (
    changedFilesInfo &&
    (globalConfig.watch || !globalConfig.passWithNoTests)
  ) {
    const {repos} = changedFilesInfo;

    const noSCM = (
      Object.keys(repos) as Array<keyof ChangedFiles['repos']>
    ).every(scm => repos[scm].size === 0);
    if (noSCM) {
      process.stderr.write(
        globalConfig.watch
          ? `\n${chalk.bold(
              '--watch',
            )} is not supported without git/hg, please use --watchAll\n`
          : `${NO_REPOSITORY_MESSAGE}\nRun with \`--passWithNoTests\` to exit with code 0\n`,
      );
      exit(1);
    }
  }

  const searchSources = contexts.map(context => new SearchSource(context));

  performance.mark('jest/getTestPaths:start');
  const testRunData: TestRunData = await Promise.all(
    contexts.map(async (context, index) => {
      const searchSource = searchSources[index];
      const matches = await getTestPaths(
        globalConfig,
        context.config,
        searchSource,
        changedFilesInfo,
        jestHooks,
        filter,
      );
      allTests = [...allTests, ...matches.tests];

      return {context, matches};
    }),
  );
  performance.mark('jest/getTestPaths:end');

  if (globalConfig.shard) {
    if (typeof sequencer.shard !== 'function') {
      throw new TypeError(
        `Shard ${globalConfig.shard.shardIndex}/${globalConfig.shard.shardCount} requested, but test sequencer ${Sequencer.name} in ${globalConfig.testSequencer} has no shard method.`,
      );
    }
    allTests = await sequencer.shard(allTests, globalConfig.shard);
  }

  allTests = await sequencer.sort(allTests);

  if (globalConfig.onlyFailures) {
    if (failedTestsCache) {
      allTests = failedTestsCache.filterTests(allTests);
    } else {
      allTests = await sequencer.allFailedTests(allTests);
    }
  }

  if (globalConfig.listTests) {
    const testsPaths = [...new Set(allTests.map(test => test.path))];
    let testsListOutput;

    if (globalConfig.json) {
      testsListOutput = JSON.stringify(testsPaths);
    } else {
      testsListOutput = testsPaths.join('\n');
    }

    if (globalConfig.outputFile) {
      const outputFile = path.resolve(process.cwd(), globalConfig.outputFile);
      fs.writeFileSync(outputFile, testsListOutput, 'utf8');
    } else {
      // eslint-disable-next-line no-console
      console.log(testsListOutput);
    }

    const results = makeEmptyAggregatedTestResult();
    onComplete?.(results);
    return {kind: 'completed', results};
  }

  const hasTests = allTests.length > 0;

  if (globalConfig.collectTests) {
    const resultOptions = {
      json: globalConfig.json,
      onComplete,
      outputFile: globalConfig.outputFile,
      outputStream,
      testResultsProcessor: globalConfig.testResultsProcessor,
    };
    if (!hasTests) {
      const results = makeEmptyAggregatedTestResult();
      results.startTime = Date.now();

      if (!globalConfig.json) {
        // eslint-disable-next-line no-console
        console.log('No tests found.');
      }

      return {
        kind: 'completed',
        results: await processResults(results, resultOptions),
      };
    }

    // Suppress reporters; circus collects tests without executing.
    const collectTestsConfig: Config.GlobalConfig = Object.freeze({
      ...globalConfig,
      collectCoverage: false,
      reporters: [],
      silent: true,
    });
    const scheduler = await createTestScheduler(collectTestsConfig, {
      startRun,
      ...testSchedulerContext,
    });
    const results = await scheduler.scheduleTests(allTests, testWatcher);

    if (!globalConfig.json) {
      printCollectedResults(results, outputStream);
    }

    return {
      kind: 'completed',
      results: await processResults(results, resultOptions),
    };
  }

  if (!hasTests) {
    const {exitWith0, message: noTestsFoundMessage} = getNoTestsFoundMessage(
      testRunData,
      globalConfig,
    );

    if (exitWith0) {
      new CustomConsole(outputStream, outputStream).log(noTestsFoundMessage);
    } else {
      new CustomConsole(outputStream, outputStream).error(noTestsFoundMessage);

      exit(1);
    }
  } else if (
    allTests.length === 1 &&
    globalConfig.silent !== true &&
    globalConfig.verbose !== false
  ) {
    const newConfig: Config.GlobalConfig = {...globalConfig, verbose: true};
    globalConfig = Object.freeze(newConfig);
  }

  let collectHandles;

  if (globalConfig.detectOpenHandles) {
    collectHandles = collectNodeHandles();
  }

  if (hasTests) {
    performance.mark('jest/globalSetup:start');
    await runGlobalHook({
      allTests,
      globalConfig,
      moduleName: 'globalSetup',
      onError: error => {
        throw error;
      },
    });
    performance.mark('jest/globalSetup:end');
  }

  let changedFiles: TestSchedulerContext['changedFiles'];
  let sourcesRelatedToTestsInChangedFiles: TestSchedulerContext['sourcesRelatedToTestsInChangedFiles'];
  let results!: AggregatedResult;
  let bailed = false;
  try {
    if (changedFilesInfo) {
      if (changedFilesInfo.changedFiles) {
        changedFiles = changedFilesInfo.changedFiles;
        const relatedFiles = await Promise.all(
          contexts.map(async (_, index) => {
            const searchSource = searchSources[index];

            return searchSource.findRelatedSourcesFromTestsInChangedFiles(
              changedFilesInfo,
            );
          }),
        );
        const sourcesRelatedToTestsInChangedFilesArray = relatedFiles.flat();
        sourcesRelatedToTestsInChangedFiles = new Set(
          sourcesRelatedToTestsInChangedFilesArray,
        );
      }
    }

    const scheduler = await createTestScheduler(globalConfig, {
      startRun,
      ...testSchedulerContext,
      changedFiles,
      sourcesRelatedToTestsInChangedFiles,
    });

    performance.mark('jest/scheduleAndRun:start', {
      detail: {numTests: allTests.length},
    });
    results = await scheduler.scheduleTests(allTests, testWatcher);
    performance.mark('jest/scheduleAndRun:end');

    bailed = hasBailed(scheduler);
    if (!bailed) {
      performance.mark('jest/cacheResults:start');
      sequencer.cacheResults(allTests, results);
      performance.mark('jest/cacheResults:end');
    }
  } catch (error) {
    // For example, a reporter threw. What `globalSetup` started still has to be
    // stopped.
    errors.add(error);
  }

  if (hasTests) {
    performance.mark('jest/globalTeardown:start');
    // A teardown that calls `process.exit(0)` must not hide an error.
    const failOnExit = () => {
      if (errors.hasErrors) {
        process.exitCode ||= 1;
      }
    };
    process.on('exit', failOnExit);
    await runGlobalHook({
      allTests,
      globalConfig,
      moduleName: 'globalTeardown',
      onError: error => errors.add(error),
      // This teardown can hang or exit, so print what went wrong before it.
      onStart: () => errors.print(),
    });
    process.off('exit', failOnExit);
    performance.mark('jest/globalTeardown:end');
  }

  errors.throwFirst();

  if (bailed) {
    return exitAndWait(globalConfig.testFailureExitCode);
  }

  // A `testResultsProcessor` can replace the results.
  const {wasInterrupted} = results;

  performance.mark('jest/processResults:start');
  const processedResults = await processResults(results, {
    collectHandles,
    json: globalConfig.json,
    onComplete,
    outputFile: globalConfig.outputFile,
    outputStream,
    testResultsProcessor: globalConfig.testResultsProcessor,
  });
  performance.mark('jest/processResults:end');

  return {
    kind: wasInterrupted ? 'interrupted' : 'completed',
    results: processedResults,
  };
}
