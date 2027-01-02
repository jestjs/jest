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
  end: 1520,
  loadTestEnvironmentEnd: 1010,
  loadTestEnvironmentStart: 1000,
  loadTestFileEnd: 1470,
  runtime: 510,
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
    setup: 50,
    tests: 50,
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
test('returns nothing without the time that loading took', () => {
  expect(
    getTimeBreakdown({
      ...createEmptyTestResult(),
      perfStats: {...perfStats, loadTestFileEnd: undefined},
    }),
  ).toBeUndefined();
});

// Guards against failing the run when a custom runner leaves out `perfStats`.
test('returns nothing for a result without `perfStats`', () => {
  expect(getTimeBreakdown({} as TestResult)).toBeUndefined();
});
