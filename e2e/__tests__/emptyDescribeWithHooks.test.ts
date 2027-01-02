/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'path';
import {skipSuiteOnJasmine} from '@jest/test-utils';
import {extractSummary} from '../Utils';
import runJest, {json as runWithJson} from '../runJest';

const dir = path.resolve(__dirname, '../empty-describe-with-hooks');

skipSuiteOnJasmine();

test('hook in empty describe', () => {
  const result = runJest(dir, ['hookInEmptyDescribe.test.js']);
  expect(result.exitCode).toBe(1);
  expect(extractSummary(result.stderr)).toMatchSnapshot();
});

test.each([
  {file: 'hookWithoutTests.test.js', pending: 0},
  {file: 'hookInEmptyDescribe.test.js', pending: 1},
])('reports the hook error when no tests run in $file', ({file, pending}) => {
  const {exitCode, json, stderr} = runWithJson(dir, [
    file,
    '--testNamePattern=nomatch',
  ]);

  expect(exitCode).toBe(1);
  expect(stderr).toContain('beforeEach() may not be used');
  expect(json.numFailedTestSuites).toBe(1);
  expect(json.numPendingTestSuites).toBe(0);
  expect(json.numPendingTests).toBe(pending);
});

test('hook in describe with skipped test', () => {
  const result = runJest(dir, ['hookInDescribeWithSkippedTest.test.js']);
  expect(result.exitCode).toBe(0);
  expect(extractSummary(result.stderr)).toMatchSnapshot();
});

test('hook in empty nested describe', () => {
  const result = runJest(dir, ['hookInEmptyNestedDescribe.test.js']);
  expect(result.exitCode).toBe(1);
  expect(extractSummary(result.stderr)).toMatchSnapshot();
});

test('multiple hooks in empty describe', () => {
  const result = runJest(dir, ['multipleHooksInEmptyDescribe.test.js']);
  expect(result.exitCode).toBe(1);
  expect(extractSummary(result.stderr)).toMatchSnapshot();
});
