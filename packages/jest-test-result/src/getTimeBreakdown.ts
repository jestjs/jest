/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {TestResult, TimeBreakdown} from './types';

// Custom runners can leave out a time, and the clock can be set back.
const getDuration = (
  start: number | undefined,
  end: number | undefined,
  transformTime = 0,
) =>
  start === undefined || end === undefined
    ? 0
    : Math.max(0, Math.round(end - start - transformTime));

/**
 * Splits the time of a test file into phases. Returns `undefined` if the
 * runner did not record loading the file and running its tests.
 */
export default function getTimeBreakdown({
  perfStats,
}: TestResult): TimeBreakdown | undefined {
  // Custom runners can leave out `perfStats`.
  if (
    perfStats?.loadTestFileStart === undefined ||
    perfStats.runTestsStart === undefined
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
    import: getDuration(
      perfStats.loadTestFileStart,
      perfStats.loadTestFileEnd,
      perfStats.loadTestFileTransformTime,
    ),
    setup:
      getDuration(
        perfStats.setupFilesStart,
        perfStats.setupFilesEnd,
        perfStats.setupFilesTransformTime,
      ) +
      getDuration(
        perfStats.loadSnapshotSerializersStart,
        perfStats.loadSnapshotSerializersEnd,
        perfStats.loadSnapshotSerializersTransformTime,
      ) +
      getDuration(
        perfStats.setupAfterEnvStart,
        perfStats.setupAfterEnvEnd,
        perfStats.setupAfterEnvTransformTime,
      ),
    // The sum of the durations of the tests would miss `beforeAll` and
    // `afterAll` hooks and count concurrent tests more than once.
    tests: getDuration(
      perfStats.runTestsStart,
      perfStats.runTestsEnd,
      perfStats.runTestsTransformTime,
    ),
    transform: Math.round(
      (perfStats.setupFilesTransformTime ?? 0) +
        (perfStats.loadSnapshotSerializersTransformTime ?? 0) +
        (perfStats.setupAfterEnvTransformTime ?? 0) +
        (perfStats.loadTestFileTransformTime ?? 0) +
        (perfStats.runTestsTransformTime ?? 0),
    ),
  };
}
