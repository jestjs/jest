/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import getTimeBreakdown from '../getTimeBreakdown';
import {createEmptyTestResult} from '../helpers';
import type {TestResult} from '../types';

const perfStats: TestResult['perfStats'] = {
  createTestEnvironmentEnd: 1010,
  createTestEnvironmentStart: 1008,
  end: 1620,
  loadSnapshotSerializersEnd: 1040,
  loadSnapshotSerializersStart: 1038,
  loadTestEnvironmentEnd: 1010,
  loadTestEnvironmentStart: 1000,
  loadTestFileEnd: 1470,
  loadTestFileStart: 1070,
  runTestsEnd: 1520,
  runTestsStart: 1470,
  runtime: 610,
  setupAfterEnvEnd: 1070,
  setupAfterEnvStart: 1040,
  setupFilesEnd: 1031,
  setupFilesStart: 1011,
  setupTestEnvironmentEnd: 1038,
  setupTestEnvironmentStart: 1032,
  slow: false,
  start: 1010,
};

test('splits the time of a test file into phases', () => {
  expect(getTimeBreakdown({...createEmptyTestResult(), perfStats})).toEqual({
    environment: 16,
    import: 400,
    setup: 52,
    tests: 50,
    transform: 0,
  });
});

test('takes the transforms out of the phases that ran them', () => {
  expect(
    getTimeBreakdown({
      ...createEmptyTestResult(),
      perfStats: {
        ...perfStats,
        loadSnapshotSerializersTransformTime: 1.2,
        loadTestFileTransformTime: 300.4,
        runTestsTransformTime: 20.2,
        setupAfterEnvTransformTime: 10.3,
        setupFilesTransformTime: 5.1,
      },
    }),
  ).toEqual({
    environment: 16,
    import: 100,
    setup: 36,
    tests: 30,
    transform: 337,
  });
});

// Guards custom runners that only record how long loading the environment took.
test('works without the time of the `setup` method', () => {
  expect(
    getTimeBreakdown({
      ...createEmptyTestResult(),
      perfStats: {
        ...perfStats,
        setupTestEnvironmentEnd: undefined,
        setupTestEnvironmentStart: undefined,
      },
    })?.environment,
  ).toBe(10);
});

// Guards against reporting the time of loading as `tests` for other runners.
test.each(['loadTestFileStart', 'runTestsStart'] as const)(
  'returns nothing without `%s`',
  name => {
    expect(
      getTimeBreakdown({
        ...createEmptyTestResult(),
        perfStats: {...perfStats, [name]: undefined},
      }),
    ).toBeUndefined();
  },
);

// Guards against a share below zero or above 100%.
test('counts a phase as zero when the clock was set back', () => {
  expect(
    getTimeBreakdown({
      ...createEmptyTestResult(),
      perfStats: {...perfStats, runTestsEnd: 1400},
    })?.tests,
  ).toBe(0);
});

// Guards against a share below zero: the two times come from different clocks.
test('counts a phase as zero when its transforms took longer', () => {
  expect(
    getTimeBreakdown({
      ...createEmptyTestResult(),
      perfStats: {...perfStats, loadTestFileTransformTime: 400.6},
    })?.import,
  ).toBe(0);
});

// Guards against failing the run when a custom runner leaves out `perfStats`.
test('returns nothing for a result without `perfStats`', () => {
  expect(getTimeBreakdown({} as TestResult)).toBeUndefined();
});
