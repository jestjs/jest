/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import chalk from 'chalk';
import type {Config} from '@jest/types';
import {pluralize} from 'jest-util';
import getNoTestFound from './getNoTestFound';
import getNoTestFoundFailed from './getNoTestFoundFailed';
import getNoTestFoundPassWithNoTests from './getNoTestFoundPassWithNoTests';
import getNoTestFoundRelatedToChangedFiles from './getNoTestFoundRelatedToChangedFiles';
import getNoTestFoundVerbose from './getNoTestFoundVerbose';
import type {TestRunData} from './types';

const MAX_SKIPPED_PATHS_TO_LIST = 10;

export default function getNoTestsFoundMessage(
  testRunData: TestRunData,
  globalConfig: Config.GlobalConfig,
): {exitWith0: boolean; message: string} {
  const exitWith0 =
    globalConfig.passWithNoTests ||
    globalConfig.lastCommit ||
    globalConfig.onlyChanged;

  if (globalConfig.onlyFailures) {
    return {exitWith0, message: getNoTestFoundFailed(globalConfig)};
  }
  if (globalConfig.onlyChanged) {
    return {
      exitWith0,
      message: getNoTestFoundRelatedToChangedFiles(globalConfig),
    };
  }

  const skippedPathsMessage = getSkippedPathsMessage(testRunData, globalConfig);

  if (globalConfig.passWithNoTests) {
    return {
      exitWith0,
      message: getNoTestFoundPassWithNoTests() + skippedPathsMessage,
    };
  }
  return {
    exitWith0,
    message:
      (testRunData.length === 1 || globalConfig.verbose
        ? getNoTestFoundVerbose(testRunData, globalConfig, exitWith0)
        : getNoTestFound(testRunData, globalConfig, exitWith0)) +
      skippedPathsMessage,
  };
}

// `--findRelatedTests` silently drops paths that no project's haste map has,
// e.g. a file outside `roots`, so say which ones were dropped.
function getSkippedPathsMessage(
  testRunData: TestRunData,
  globalConfig: Config.GlobalConfig,
): string {
  if (!globalConfig.findRelatedTests || testRunData.length === 0) {
    return '';
  }

  const skippedPathsByProject = testRunData.map(
    ({matches}) => new Set(matches.skippedPaths),
  );
  const skippedPaths = [...skippedPathsByProject[0]].filter(skippedPath =>
    skippedPathsByProject.every(projectPaths => projectPaths.has(skippedPath)),
  );

  if (skippedPaths.length === 0) {
    return '';
  }

  const one = skippedPaths.length === 1;
  const lines = skippedPaths
    .slice(0, MAX_SKIPPED_PATHS_TO_LIST)
    .map(
      skippedPath =>
        `  ${path.relative(globalConfig.rootDir, skippedPath) || '.'}`,
    );
  if (skippedPaths.length > MAX_SKIPPED_PATHS_TO_LIST) {
    lines.push(`  and ${skippedPaths.length - MAX_SKIPPED_PATHS_TO_LIST} more`);
  }
  return `\n${chalk.yellow(
    `${pluralize('path', skippedPaths.length, 's')} passed to ` +
      `\`--findRelatedTests\` ${one ? 'is' : 'are'} not known to Jest, ` +
      `so no related tests were looked up for ${one ? 'it' : 'them'}:\n` +
      `${lines.join('\n')}\n` +
      `Make sure ${one ? 'it exists, is' : 'they exist, are'} inside \`roots\`, ` +
      `${one ? 'is' : 'are'} not matched by \`modulePathIgnorePatterns\`, and ` +
      `${one ? 'has' : 'have'} an extension listed in \`moduleFileExtensions\`.`,
  )}`;
}
