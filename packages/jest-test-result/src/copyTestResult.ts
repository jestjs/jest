/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {deepCyclicCopy} from 'jest-util';
import {copyAsUnpacked} from './packedValue';
import type {AssertionResult, TestResult} from './types';

/** Copies a result without references to the realm of the test file. */
export function copyAssertionResult<T extends AssertionResult>(result: T): T {
  const {failureDetails, ...rest} = result;

  return {
    ...deepCyclicCopy(rest, {keepPrototype: false}),
    failureDetails: copyAsUnpacked(failureDetails),
  } as T;
}

/** Copies a result without references to the realm of the test file. */
export const copyTestResult = (testResult: TestResult): TestResult => ({
  ...deepCyclicCopy({...testResult, testResults: []}, {keepPrototype: false}),
  // `map` would create the array in the realm of the test file.
  testResults: Array.from(testResult.testResults, copyAssertionResult),
});
