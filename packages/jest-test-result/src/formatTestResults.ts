/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import getTimeBreakdown from './getTimeBreakdown';
import type {
  AggregatedResult,
  CodeCoverageFormatter,
  CodeCoverageReporter,
  FormattedTestResult,
  FormattedTestResults,
  TestResult,
} from './types';

const formatTestResult = (
  testResult: TestResult,
  codeCoverageFormatter?: CodeCoverageFormatter,
  reporter?: CodeCoverageReporter,
): FormattedTestResult => {
  if (testResult.testExecError) {
    const now = Date.now();
    return {
      assertionResults: testResult.testResults,
      coverage: {},
      endTime: now,
      memoryUsage: testResult.memoryUsage,
      message: testResult.failureMessage ?? testResult.testExecError.message,
      name: testResult.testFilePath,
      retriedSetups: testResult.retriedSetups,
      startTime: now,
      status: 'failed',
      summary: '',
    };
  }

  if (testResult.skipped) {
    const now = Date.now();
    return {
      assertionResults: testResult.testResults,
      coverage: {},
      endTime: now,
      memoryUsage: testResult.memoryUsage,
      message: testResult.failureMessage ?? '',
      name: testResult.testFilePath,
      startTime: now,
      status: 'skipped',
      summary: '',
    };
  }

  const allTestsExecuted = testResult.numPendingTests === 0;
  const allTestsPassed = testResult.numFailingTests === 0;
  return {
    assertionResults: testResult.testResults,
    coverage:
      codeCoverageFormatter == null
        ? testResult.coverage
        : codeCoverageFormatter(testResult.coverage, reporter),
    endTime: testResult.perfStats.end,
    memoryUsage: testResult.memoryUsage,
    message: testResult.failureMessage ?? '',
    name: testResult.testFilePath,
    retriedSetups: testResult.retriedSetups,
    startTime: testResult.perfStats.start,
    status: allTestsPassed
      ? allTestsExecuted
        ? 'passed'
        : 'focused'
      : 'failed',
    summary: '',
  };
};

export default function formatTestResults(
  results: AggregatedResult,
  codeCoverageFormatter?: CodeCoverageFormatter,
  reporter?: CodeCoverageReporter,
): FormattedTestResults {
  const testResults = results.testResults.map(testResult => ({
    ...formatTestResult(testResult, codeCoverageFormatter, reporter),
    timeBreakdown: getTimeBreakdown(testResult),
  }));

  return {...results, testResults};
}
