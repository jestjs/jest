/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {AggregatedResult, Test, TestContext} from '@jest/test-result';
import type {ChangedFiles} from 'jest-changed-files';

export type Stats = {
  roots: number;
  testMatch: number;
  testPathIgnorePatterns: number;
  testRegex: number;
  testPathPatterns?: number;
};

export type TestRunData = Array<{
  context: TestContext;
  matches: {
    allTests: number;
    tests: Array<Test>;
    total?: number;
    stats?: Stats;
    skippedPaths?: Array<string>;
  };
}>;

export type TestPathCases = Array<{
  stat: keyof Stats;
  isMatch: (path: string) => boolean;
}>;

export type TestPathCasesWithPathPattern = TestPathCases & {
  testPathPatterns: (path: string) => boolean;
};

export type Filter = (testPaths: Array<string>) => Promise<{
  filtered: Array<string>;
}>;

export type ChangedFilesFailure = {
  kind: 'changed-files-failed';
  message: string;
};

export type ChangedFilesResult = ChangedFiles | ChangedFilesFailure;

export type RunOutcome =
  | ChangedFilesFailure
  | {
      kind: 'bailed';
      /** `testResultsProcessor` has not run, and `openHandles` is not filled in. */
      results: AggregatedResult;
    }
  | {kind: 'completed'; results: AggregatedResult}
  | {kind: 'interrupted'; results: AggregatedResult}
  | {kind: 'listed'; testPaths: Array<string>}
  | {kind: 'no-repository'; message: string}
  | {kind: 'no-tests'; message: string};
