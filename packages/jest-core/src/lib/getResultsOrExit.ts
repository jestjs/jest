/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import chalk from 'chalk';
import type {AggregatedResult} from '@jest/test-result';
import type {Config} from '@jest/types';
import type {
  ChangedFilesFailure,
  ChangedFilesResult,
  RunOutcome,
} from '../types';
import exitAndWait from './exitAndWait';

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
): Promise<AggregatedResult> {
  switch (outcome.kind) {
    case 'completed':
    case 'interrupted':
      return outcome.results;
    case 'bailed':
      return exitAndWait(globalConfig.testFailureExitCode);
    case 'changed-files-failed':
      return exitWithChangedFilesFailure(outcome);
  }
}
