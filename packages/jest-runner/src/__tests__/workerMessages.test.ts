/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {createEmptyTestResult} from '@jest/test-result';
import {packTestResult, unpackTestResult} from '../workerMessages';

test('accepts results of custom test runners without `failureDetails`', () => {
  const testResult = JSON.parse(
    JSON.stringify({
      ...createEmptyTestResult(),
      testResults: [{status: 'passed', title: 'test'}],
    }),
  );

  expect(unpackTestResult(packTestResult(testResult))).toEqual(testResult);
});
