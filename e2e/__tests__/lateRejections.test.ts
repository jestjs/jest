/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {skipSuiteOnJasmine} from '@jest/test-utils';
import {extractSummary} from '../Utils';
import {json as runWithJson} from '../runJest';

skipSuiteOnJasmine();

test.each([
  ['a test', 'inTest', 'rejected in a test'],
  ['a test that also throws', 'inFailedTest', 'rejected in a test'],
  ['a beforeAll hook', 'inBeforeAll', 'rejected in beforeAll'],
  ['an afterAll hook', 'inAfterAll', 'rejected in afterAll'],
  ['the test file', 'outsideTests', 'rejected outside of tests'],
  ['a test with fake timers', 'withFakeTimers', 'rejected with fake timers'],
])('reports a rejection that %s does not wait for', (_, testFile, message) => {
  const {exitCode, json, stderr} = runWithJson('late-rejections', [
    '--runInBand',
    `__tests__/${testFile}.test.js`,
    '__tests__/passes.test.js',
  ]);

  expect(exitCode).toBe(1);
  expect(json.numTotalTestSuites).toBe(2);
  expect(json.numFailedTestSuites).toBe(1);
  expect(json.numPassedTestSuites).toBe(1);
  const {rest} = extractSummary(stderr);
  expect(rest).toContain('Unhandled promise rejection');
  expect(rest).toContain(message);
});

test('reports the error that a test throws next to its rejection', () => {
  const {stderr} = runWithJson('late-rejections', [
    '__tests__/inFailedTest.test.js',
  ]);

  expect(stderr).toContain('thrown in a test');
  expect(stderr).toContain('rejected in a test');
});
