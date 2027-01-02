/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {WriteStream} from 'node:tty';
import chalk from 'chalk';
import {CustomConsole} from '@jest/console';
import {
  type AggregatedResult,
  makeEmptyAggregatedTestResult,
} from '@jest/test-result';
import type {Config} from '@jest/types';
import type {
  ChangedFilesFailure,
  ChangedFilesResult,
  RunOutcome,
} from '../types';
import exitAndWait from './exitAndWait';
import printTestPaths from './printTestPaths';

function exitWithChangedFilesFailure({message}: ChangedFilesFailure): never {
  console.error(chalk.red(`\n\n${message}`));
  process.exit(1);
}

/**
 * Exits as soon as the version control command fails, which can be long before
 * the run needs the changed files.
 */
export async function exitIfChangedFilesFailed(
  changedFilesPromise: Promise<ChangedFilesResult> | undefined,
): Promise<void> {
  const changedFiles = await changedFilesPromise;
  if (changedFiles && 'kind' in changedFiles) {
    exitWithChangedFilesFailure(changedFiles);
  }
}

export default async function getResultsOrExit(
  outcome: RunOutcome,
  globalConfig: Config.GlobalConfig,
  outputStream: WriteStream,
): Promise<AggregatedResult> {
  switch (outcome.kind) {
    case 'completed':
    case 'interrupted':
      return outcome.results;
    case 'listed':
      printTestPaths(outcome.testPaths, globalConfig);
      return makeEmptyAggregatedTestResult();
    case 'bailed':
      return exitAndWait(globalConfig.testFailureExitCode);
    case 'changed-files-failed':
      return exitWithChangedFilesFailure(outcome);
    case 'no-repository':
      process.stderr.write(
        globalConfig.watch
          ? `\n${chalk.bold(
              '--watch',
            )} is not supported without git/hg, please use --watchAll\n`
          : `${outcome.message}\nRun with \`--passWithNoTests\` to exit with code 0\n`,
      );
      return exitAndWait(1);
    case 'no-tests':
      new CustomConsole(outputStream, outputStream).error(outcome.message);
      return exitAndWait(1);
  }
}
