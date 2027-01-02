/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {V8Coverage} from 'collect-v8-coverage';
import type {CoverageMap, CoverageMapData} from 'istanbul-lib-coverage';
import type {ConsoleBuffer} from '@jest/console';
import type {Circus, Config, TestResult, TransformTypes} from '@jest/types';
import type {IHasteFS, IModuleMap} from 'jest-haste-map';
import type Resolver from 'jest-resolve';

export type RuntimeTransformResult = TransformTypes.TransformResult;

export type V8CoverageResult = Array<{
  codeTransformResult: RuntimeTransformResult | undefined;
  result: V8Coverage[number];
}>;

export type SerializableError = TestResult.SerializableError;

export type FailedAssertion = {
  matcherName?: string;
  message?: string;
  actual?: unknown;
  pass?: boolean;
  passed?: boolean;
  expected?: unknown;
  isNot?: boolean;
  stack?: string;
  error?: unknown;
};

export type AssertionLocation = {
  fullName: string;
  path: string;
};

export type Status = AssertionResult['status'];

export type AssertionResult = TestResult.AssertionResult;

export type RetriedSetup = TestResult.RetriedSetup;

export type FormattedAssertionResult = Pick<
  AssertionResult,
  | 'ancestorTitles'
  | 'duration'
  | 'failedAttempts'
  | 'fullName'
  | 'location'
  | 'status'
  | 'title'
> & {
  failureMessages: AssertionResult['failureMessages'] | null;
};

export type AggregatedResultWithoutCoverage = {
  numFailedTests: number;
  numFailedTestSuites: number;
  numPassedTests: number;
  numPassedTestSuites: number;
  numPendingTests: number;
  numTodoTests: number;
  numPendingTestSuites: number;
  numRuntimeErrorTestSuites: number;
  numTotalTests: number;
  numTotalTestSuites: number;
  openHandles: Array<Error>;
  snapshot: SnapshotSummary;
  startTime: number;
  success: boolean;
  testResults: Array<TestResult>;
  wasInterrupted: boolean;
  runExecError?: SerializableError;
};

export type AggregatedResult = AggregatedResultWithoutCoverage & {
  coverageMap?: CoverageMap | null;
};

export type TestResultsProcessor = (
  results: AggregatedResult,
) => AggregatedResult | Promise<AggregatedResult>;

export type Suite = {
  title: string;
  suites: Array<Suite>;
  tests: Array<AssertionResult>;
};

export type TestCaseResult = AssertionResult & {startedAt?: number | null};

export type TestResult = {
  console?: ConsoleBuffer;
  coverage?: CoverageMapData;
  displayName?: Config.DisplayName;
  /**
   * Whether [`test.failing()`](https://jestjs.io/docs/api#testfailingname-fn-timeout)
   * was used.
   */
  failing?: boolean;
  failureMessage?: string | null;
  leaks: boolean;
  memoryUsage?: number;
  numFailingTests: number;
  numPassingTests: number;
  numPendingTests: number;
  numTodoTests: number;
  openHandles: Array<Error>;
  perfStats: {
    /**
     * The part of `loadTestEnvironment` for the test environment itself: loading
     * its file, with the transform of that file, and running its constructor.
     */
    createTestEnvironmentEnd?: number;
    createTestEnvironmentStart?: number;
    end: number;
    /** Loading `snapshotSerializers`. Only `jest-circus` sets it. */
    loadSnapshotSerializersEnd?: number;
    loadSnapshotSerializersStart?: number;
    loadSnapshotSerializersTransformTime?: number;
    /**
     * Everything that a test file runs in: loading the transformers, the test
     * framework, the runtime and the test environment, with the transforms of
     * those files, and creating the environment.
     */
    loadTestEnvironmentEnd: number;
    loadTestEnvironmentStart: number;
    /** Loading the test file and its imports. Only `jest-circus` sets it. */
    loadTestFileEnd?: number;
    loadTestFileStart?: number;
    /** The milliseconds of this phase that transforms took. */
    loadTestFileTransformTime?: number;
    /** Running the tests and their hooks. Only `jest-circus` sets it. */
    runTestsEnd?: number;
    runTestsStart?: number;
    runTestsTransformTime?: number;
    runtime: number;
    setupAfterEnvEnd: number;
    setupAfterEnvStart: number;
    setupAfterEnvTransformTime?: number;
    setupFilesEnd: number;
    setupFilesStart: number;
    setupFilesTransformTime?: number;
    /** The `setup` method of the test environment. */
    setupTestEnvironmentEnd?: number;
    setupTestEnvironmentStart?: number;
    slow: boolean;
    start: number;
  };
  retriedSetups?: Array<RetriedSetup>;
  skipped: boolean;
  snapshot: {
    added: number;
    fileDeleted: boolean;
    matched: number;
    unchecked: number;
    uncheckedKeys: Array<string>;
    unmatched: number;
    updated: number;
  };
  testExecError?: SerializableError;
  testFilePath: string;
  testResults: Array<AssertionResult>;
  v8Coverage?: V8CoverageResult;
};

export type FormattedTestResult = {
  message: string;
  name: string;
  summary: string;
  status: 'failed' | 'passed' | 'skipped' | 'focused';
  startTime: number;
  endTime: number;
  coverage: unknown;
  /** Bytes of heap in use after the test file, with `logHeapUsage`. */
  memoryUsage?: number;
  assertionResults: Array<FormattedAssertionResult>;
  retriedSetups?: Array<RetriedSetup>;
  timeBreakdown?: TimeBreakdown;
};

/**
 * Milliseconds that a test file spent in each phase. Phases don't overlap, and
 * new ones can be added.
 */
export type TimeBreakdown = {
  environment: number;
  import: number;
  setup: number;
  tests: number;
  transform: number;
};

export type FormattedTestResults = {
  coverageMap?: CoverageMap | null | undefined;
  numFailedTests: number;
  numFailedTestSuites: number;
  numPassedTests: number;
  numPassedTestSuites: number;
  numPendingTests: number;
  numPendingTestSuites: number;
  numRuntimeErrorTestSuites: number;
  numTotalTests: number;
  numTotalTestSuites: number;
  snapshot: SnapshotSummary;
  startTime: number;
  success: boolean;
  testResults: Array<FormattedTestResult>;
  wasInterrupted: boolean;
};

export type CodeCoverageReporter = unknown;

export type CodeCoverageFormatter = (
  coverage: CoverageMapData | null | undefined,
  reporter: CodeCoverageReporter,
) => Record<string, unknown> | null | undefined;

export type UncheckedSnapshot = {
  filePath: string;
  keys: Array<string>;
};

export type SnapshotSummary = {
  added: number;
  didUpdate: boolean;
  failure: boolean;
  filesAdded: number;
  filesRemoved: number;
  filesRemovedList: Array<string>;
  filesUnmatched: number;
  filesUpdated: number;
  matched: number;
  total: number;
  unchecked: number;
  uncheckedKeysByFile: Array<UncheckedSnapshot>;
  unmatched: number;
  updated: number;
};

/** Options for one file, for the runner. */
export type TestFileOptions = {
  [option: string]: unknown;
  /**
   * Replaces `testNamePattern` from the global config for this file. An empty
   * string selects every test.
   */
  testNamePattern?: string;
};

export type Test = {
  context: TestContext;
  duration?: number;
  options?: TestFileOptions;
  path: string;
};

export type TestContext = {
  config: Config.ProjectConfig;
  hasteFS: IHasteFS;
  moduleMap: IModuleMap;
  resolver: Resolver;
};

// Typings for `sendMessageToJest` events
export type TestEvents = {
  'test-file-start': [Test];
  'test-file-success': [Test, TestResult];
  'test-file-failure': [Test, SerializableError];
  /**
   * A runner should add the test that it was asked to run. The path doesn't say
   * which project a test case belongs to if its file is in more than one.
   */
  'test-case-start': [string, Circus.TestCaseStartInfo, Test?];
  /**
   * A runner should add the test that it was asked to run. The path doesn't say
   * which project a test case belongs to if its file is in more than one.
   */
  'test-case-result': [string, TestCaseResult, Test?];
};

export type TestFileEvent<T extends keyof TestEvents = keyof TestEvents> = (
  eventName: T,
  args: TestEvents[T],
) => unknown;
