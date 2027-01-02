/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import type {Config} from '@jest/types';
import {escapePathForRegex} from 'jest-regex-util';
import {
  globsToMatcher,
  loadMockResolver,
  replacePathSepForGlob,
} from 'jest-util';
import type {ShouldInstrumentOptions} from './types';

const MOCKS_PATTERN = new RegExp(
  escapePathForRegex(`${path.sep}__mocks__${path.sep}`),
);

const cachedRegexes = new Map<string, RegExp>();
const getRegex = (regexStr: string) => {
  if (!cachedRegexes.has(regexStr)) {
    cachedRegexes.set(regexStr, new RegExp(regexStr));
  }

  const regex = cachedRegexes.get(regexStr)!;

  // prevent stateful regexes from breaking, just in case
  regex.lastIndex = 0;

  return regex;
};

const isManualMock = (filename: string, config: Config.ProjectConfig) =>
  config.mockResolver
    ? loadMockResolver(config.mockResolver).resolveModulePath(filename) !== null
    : MOCKS_PATTERN.test(filename);

export default function shouldInstrument(
  filename: string,
  options: ShouldInstrumentOptions,
  config: Config.ProjectConfig,
  loadedFilenames?: Array<string>,
): boolean {
  if (!options.collectCoverage) {
    return false;
  }

  if (
    config.forceCoverageMatch.length > 0 &&
    globsToMatcher(config.forceCoverageMatch)(filename)
  ) {
    return true;
  }

  if (
    config.testPathIgnorePatterns.every(
      pattern => !getRegex(pattern).test(filename),
    )
  ) {
    if (
      config.testRegex.some(regex => new RegExp(regex).test(filename)) ||
      globsToMatcher(config.testMatch)(replacePathSepForGlob(filename))
    ) {
      return false;
    }
  }

  if (
    loadedFilenames != null &&
    options.collectCoverageFrom.length === 0 &&
    !loadedFilenames.includes(filename)
  ) {
    return false;
  }

  if (
    // still cover if `only` is specified
    options.collectCoverageFrom.length > 0 &&
    !globsToMatcher(options.collectCoverageFrom)(
      replacePathSepForGlob(
        path.relative(options.globalRootDir ?? config.rootDir, filename),
      ),
    )
  ) {
    return false;
  }

  if (
    config.coveragePathIgnorePatterns.some(pattern =>
      new RegExp(pattern).test(filename),
    ) ||
    config.globalSetup === filename ||
    config.globalTeardown === filename ||
    config.setupFiles.includes(filename) ||
    config.setupFilesAfterEnv.includes(filename) ||
    isManualMock(filename, config)
  ) {
    return false;
  }

  if (options.changedFiles && !options.changedFiles.has(filename)) {
    if (!options.sourcesRelatedToTestsInChangedFiles?.has(filename)) {
      return false;
    }
  }

  return !filename.endsWith('.json');
}
