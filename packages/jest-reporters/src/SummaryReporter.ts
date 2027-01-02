/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import chalk from 'chalk';
import type {
  AggregatedResult,
  SnapshotSummary,
  TestContext,
} from '@jest/test-result';
import type {Config} from '@jest/types';
import {pluralize} from 'jest-util';
import BaseReporter from './BaseReporter';
import formatTestPath from './formatTestPath';
import getResultHeader from './getResultHeader';
import getSlowestImports from './getSlowestImports';
import getSnapshotSummary from './getSnapshotSummary';
import getSummary from './getSummary';
import printDisplayName from './printDisplayName';
import type {ReporterOnStartOptions} from './types';

const {npm_config_user_agent, npm_lifecycle_event, npm_lifecycle_script} =
  process.env;

export type SummaryReporterOptions = {
  summaryThreshold?: number;
};

export default class SummaryReporter extends BaseReporter {
  private _estimatedTime: number;
  private readonly _globalConfig: Config.GlobalConfig;
  private readonly _summaryThreshold: number;

  static readonly filename = __filename;

  constructor(
    globalConfig: Config.GlobalConfig,
    options?: SummaryReporterOptions,
  ) {
    super();
    this._globalConfig = globalConfig;
    this._estimatedTime = 0;
    this._validateOptions(options);
    this._summaryThreshold = options?.summaryThreshold ?? 20;
  }

  private _validateOptions(options?: SummaryReporterOptions) {
    if (
      options?.summaryThreshold &&
      typeof options.summaryThreshold !== 'number'
    ) {
      throw new TypeError('The option summaryThreshold should be a number');
    }
  }

  override onRunStart(
    aggregatedResults: AggregatedResult,
    options: ReporterOnStartOptions,
  ): void {
    super.onRunStart(aggregatedResults, options);
    this._estimatedTime = options.estimatedTime;
  }

  override onRunComplete(
    testContexts: Set<TestContext>,
    aggregatedResults: AggregatedResult,
  ): void {
    const {numTotalTestSuites, testResults, wasInterrupted} = aggregatedResults;
    if (!numTotalTestSuites) {
      return;
    }

    const lastResult = testResults.at(-1);
    // Print a newline if the last test did not fail to line up newlines
    // similar to when an error would have been thrown in the test.
    if (
      lastResult &&
      !this._globalConfig.verbose &&
      !lastResult.numFailingTests &&
      !lastResult.testExecError
    ) {
      this.log('');
    }

    this._printSummary(aggregatedResults, this._globalConfig);
    this._printFlakyTests(aggregatedResults, this._globalConfig);
    this._printSnapshotSummary(aggregatedResults.snapshot, this._globalConfig);

    const {hasUnmeasuredImports, importDurations} = aggregatedResults;
    if (importDurations && Object.keys(importDurations).length > 0) {
      this.log(
        `${getSlowestImports(importDurations, this._globalConfig.rootDir)}\n`,
      );
    }
    if (hasUnmeasuredImports) {
      this.log(
        `${chalk.yellow(
          'Some ES modules were not measured, because Jest loaded them asynchronously. It does so for modules with a top-level `await` and the modules that import them, if the resolver or transformer is async-only, and on Node 22.',
        )}\n`,
      );
    }

    let message = getSummary(aggregatedResults, {
      estimatedTime: this._estimatedTime,
      seed: this._globalConfig.seed,
      showSeed: this._globalConfig.showSeed,
    });

    if (!this._globalConfig.silent) {
      message += `\n${
        wasInterrupted
          ? chalk.bold.red('Test run was interrupted.')
          : this._getTestSummary(testContexts, this._globalConfig)
      }`;
    }
    this.log(message);
  }

  private _printSnapshotSummary(
    snapshots: SnapshotSummary,
    globalConfig: Config.GlobalConfig,
  ) {
    if (!(
      snapshots.added ||
      snapshots.filesRemoved ||
      snapshots.unchecked ||
      snapshots.unmatched ||
      snapshots.updated
    )) {
      return;
    }

    let updateCommand;
    const event = npm_lifecycle_event || '';
    const isYarn =
      typeof npm_config_user_agent === 'string' &&
      npm_config_user_agent.includes('yarn');
    const scriptUsesJest =
      typeof npm_lifecycle_script === 'string' &&
      npm_lifecycle_script.includes('jest');

    if (globalConfig.watch || globalConfig.watchAll) {
      updateCommand = 'press `u`';
    } else if (event && event !== 'npx' && scriptUsesJest) {
      // npx sets the lifecycle event to "npx". That is not a package script,
      // so `npm run npx -- -u` can never update the snapshots.
      updateCommand = isYarn
        ? `run \`yarn run ${event} -u\``
        : `run \`npm run ${event} -- -u\``;
    } else {
      updateCommand = 're-run jest with `-u`';
    }

    const snapshotSummary = getSnapshotSummary(
      snapshots,
      globalConfig,
      updateCommand,
    );
    for (const summary of snapshotSummary) this.log(summary);

    this.log(''); // print empty line
  }

  private _printSummary(
    aggregatedResults: AggregatedResult,
    globalConfig: Config.GlobalConfig,
  ) {
    // If there were any failing tests and there was a large number of tests
    // executed, re-print the failing results at the end of execution output.
    const failedTests = aggregatedResults.numFailedTests;
    const runtimeErrors = aggregatedResults.numRuntimeErrorTestSuites;
    if (!(
      failedTests + runtimeErrors > 0 &&
      aggregatedResults.numTotalTestSuites > this._summaryThreshold
    )) {
      return;
    }

    this.log(chalk.bold('Summary of all failing tests'));
    for (const testResult of aggregatedResults.testResults) {
      const {failureMessage} = testResult;
      if (failureMessage) {
        process.stderr.write(
          `${getResultHeader(testResult, globalConfig)}\n${failureMessage}\n`,
        );
      }
    }
    this.log(''); // print empty line
  }

  private _printFlakyTests(
    aggregatedResults: AggregatedResult,
    globalConfig: Config.GlobalConfig,
  ) {
    const flakyTests = aggregatedResults.testResults
      .flatMap(({displayName, retriedSetups = [], testFilePath, testResults}) =>
        [
          ...retriedSetups.map(({titles, ...setup}) => ({
            ...setup,
            titles: [...titles, 'beforeAll'],
          })),
          ...testResults.map(
            ({ancestorTitles, failedAttempts, status, title}) => ({
              failedAttempts,
              status,
              titles: [...ancestorTitles, title],
            }),
          ),
        ]
          .filter(
            ({failedAttempts, status}) => failedAttempts && status === 'passed',
          )
          .map(({failedAttempts = 0, titles}) => ({
            displayName,
            failedAttempts,
            testFilePath,
            titles,
          })),
      )
      // The results are in the order in which the test files finished.
      .sort(
        (a, b) =>
          a.testFilePath.localeCompare(b.testFilePath) ||
          (a.displayName?.name ?? '').localeCompare(b.displayName?.name ?? ''),
      );

    if (flakyTests.length === 0) {
      return;
    }

    this.log(chalk.bold.yellow('Flaky tests that passed on a retry'));
    for (const {
      displayName,
      failedAttempts,
      testFilePath,
      titles,
    } of flakyTests) {
      // The same file can run in several projects.
      const project = displayName ? `${printDisplayName({displayName})} ` : '';
      this.log(
        `  ${project}${formatTestPath(globalConfig, testFilePath)} \u203A ${titles.join(' \u203A ')} (failed ${pluralize('time', failedAttempts)})`,
      );
    }
    this.log(''); // print empty line
  }

  private _getTestSummary(
    testContexts: Set<TestContext>,
    globalConfig: Config.GlobalConfig,
  ) {
    const testPathPatterns = globalConfig.testPathPatterns;
    const runsPaths =
      globalConfig.runTestsByPath && globalConfig.nonFlagArgs.length > 0;

    const getMatchingTestsInfo = () => {
      const prefix = globalConfig.findRelatedTests
        ? ' related to files matching '
        : ' matching ';

      return chalk.dim(prefix) + testPathPatterns.toPretty();
    };

    let testInfo = '';

    if (runsPaths) {
      testInfo = chalk.dim(' within paths');
    } else if (globalConfig.onlyChanged) {
      testInfo = chalk.dim(' related to changed files');
    } else if (testPathPatterns.isSet()) {
      testInfo = getMatchingTestsInfo();
    }

    let nameInfo = '';

    if (runsPaths) {
      nameInfo = ` ${globalConfig.nonFlagArgs.map(p => `"${p}"`).join(', ')}`;
    } else if (globalConfig.testNamePattern) {
      nameInfo = `${chalk.dim(' with tests matching ')}"${
        globalConfig.testNamePattern
      }"`;
    }

    const contextInfo =
      testContexts.size > 1
        ? chalk.dim(' in ') + testContexts.size + chalk.dim(' projects')
        : '';

    return (
      chalk.dim('Ran all test suites') +
      testInfo +
      nameInfo +
      contextInfo +
      chalk.dim('.')
    );
  }
}
