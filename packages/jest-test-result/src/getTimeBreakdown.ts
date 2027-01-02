/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {TestResult, TimeBreakdown} from './types';

/**
 * Splits the time of a test file into phases. Returns `undefined` if the
 * runner did not record when loading the file finished.
 */
export default function getTimeBreakdown({
  perfStats,
}: TestResult): TimeBreakdown | undefined {
  // Custom runners can leave out `perfStats`.
  const loadTestFileEnd = perfStats?.loadTestFileEnd;
  if (loadTestFileEnd === undefined) {
    return undefined;
  }

  const {setupTestEnvironmentEnd = 0, setupTestEnvironmentStart = 0} =
    perfStats;

  return {
    environment:
      perfStats.loadTestEnvironmentEnd -
      perfStats.loadTestEnvironmentStart +
      (setupTestEnvironmentEnd - setupTestEnvironmentStart),
    import: loadTestFileEnd - perfStats.setupAfterEnvEnd,
    setup:
      perfStats.setupFilesEnd -
      perfStats.setupFilesStart +
      (perfStats.setupAfterEnvEnd - perfStats.setupAfterEnvStart),
    // The sum of the durations of the tests would miss `beforeAll` and
    // `afterAll` hooks and count concurrent tests more than once.
    tests: perfStats.end - loadTestFileEnd,
  };
}
