/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {EncodedSourceMap} from '@jridgewell/trace-mapping';
import type {FileCoverageData} from 'istanbul-lib-coverage';
import type {
  AggregatedResult,
  Test,
  TestCaseResult,
  TestContext,
  TestResult,
} from '@jest/test-result';
import type {Circus, Config} from '@jest/types';

export type ReporterOnStartOptions = {
  estimatedTime: number;
  showStatus: boolean;
};

export interface Reporter {
  readonly onTestResult?: (
    test: Test,
    testResult: TestResult,
    aggregatedResult: AggregatedResult,
  ) => Promise<void> | void;
  readonly onTestFileResult?: (
    test: Test,
    testResult: TestResult,
    aggregatedResult: AggregatedResult,
  ) => Promise<void> | void;
  /**
   * Called before running a spec (prior to `before` hooks)
   * Not called for `skipped` and `todo` specs
   */
  readonly onTestCaseStart?: (
    test: Test,
    testCaseStartInfo: Circus.TestCaseStartInfo,
  ) => Promise<void> | void;
  readonly onTestCaseResult?: (
    test: Test,
    testCaseResult: TestCaseResult,
  ) => Promise<void> | void;
  readonly onRunStart?: (
    results: AggregatedResult,
    options: ReporterOnStartOptions,
  ) => Promise<void> | void;
  readonly onTestStart?: (test: Test) => Promise<void> | void;
  readonly onTestFileStart?: (test: Test) => Promise<void> | void;
  readonly onRunComplete?: (
    testContexts: Set<TestContext>,
    results: AggregatedResult,
  ) => Promise<void> | void;
  readonly getLastError?: () => Error | void;
}

export type ReporterContext = {
  firstRun: boolean;
  previousSuccess: boolean;
  changedFiles?: Set<string>;
  sourcesRelatedToTestsInChangedFiles?: Set<string>;
  startRun?: (globalConfig: Config.GlobalConfig) => unknown;
};

export type SummaryOptions = {
  currentTestCases?: Array<{test: Test; testCaseResult: TestCaseResult}>;
  estimatedTime?: number;
  roundTime?: boolean;
  width?: number;
  showSeed?: boolean;
  /** Shows where the time of a long run went. */
  showTimeBreakdown?: boolean;
  seed?: number;
};

/**
 * Coverage of one script. A reporter can get several items for the same script.
 * All paths are absolute, so another machine has to use the same directories or
 * replace them. The format can change in any release.
 */
export type RawCoverage =
  | {kind: 'istanbul'; data: FileCoverageData}
  | {
      kind: 'v8';
      /**
       * `count` is how often tests collected exactly the same coverage.
       * `functions` stays serialized, because there can be many of them.
       */
      results: Array<{count: number; functions: string}>;
      /** The code of a script that Jest did not transform. */
      source?: string;
      transform?: RawCoverageTransform;
      url: string;
    }
  /** A tested script whose source map is broken, so it has no coverage. */
  | {kind: 'unreadable'; url: string};

export type RawCoverageTransform = {
  code: string;
  /** Left out if the source map has the same content, or if it equals `code`. */
  originalCode?: string;
  sourceMap?: EncodedSourceMap;
};
