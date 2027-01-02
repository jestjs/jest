/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {TestResult, TimeBreakdown} from './types';

// Custom runners can leave out a time, and the clock can be set back.
const getDuration = (start: number | undefined, end: number | undefined) =>
  start === undefined || end === undefined ? 0 : Math.max(0, end - start);

/**
 * Splits the time of a test file into phases. Returns `undefined` if the
 * runner did not record when loading the file and running its tests finished.
 */
export default function getTimeBreakdown({
  perfStats,
}: TestResult): TimeBreakdown | undefined {
  // Custom runners can leave out `perfStats`.
  if (
    perfStats?.loadTestFileEnd === undefined ||
    perfStats.runTestsEnd === undefined
  ) {
    return undefined;
  }

  return {
    environment:
      getDuration(
        perfStats.loadTestEnvironmentStart,
        perfStats.loadTestEnvironmentEnd,
      ) +
      getDuration(
        perfStats.setupTestEnvironmentStart,
        perfStats.setupTestEnvironmentEnd,
      ),
    import: getDuration(perfStats.setupAfterEnvEnd, perfStats.loadTestFileEnd),
    setup:
      getDuration(perfStats.setupFilesStart, perfStats.setupFilesEnd) +
      getDuration(perfStats.setupAfterEnvStart, perfStats.setupAfterEnvEnd),
    // The sum of the durations of the tests would miss `beforeAll` and
    // `afterAll` hooks and count concurrent tests more than once.
    tests: getDuration(perfStats.loadTestFileEnd, perfStats.runTestsEnd),
  };
}
