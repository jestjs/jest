/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {skipSuiteOnJasmine} from '@jest/test-utils';
import {json as runWithJson} from '../runJest';

skipSuiteOnJasmine();

test('assertions in `beforeAll` and `afterAll` do not count for a test', () => {
  const {json} = runWithJson('hook-assertions', ['hookAssertions.test.js']);

  expect(
    json.testResults[0].assertionResults.map(
      ({numPassingAsserts, status, title}) => [
        title,
        status,
        numPassingAsserts,
      ],
    ),
  ).toEqual([
    ['first', 'passed', 1],
    ['counts beforeEach', 'passed', 1],
    ['after afterAll', 'passed', 0],
    ['without assertions', 'failed', 0],
  ]);
});

test('`expect.hasAssertions` needs an assertion in the test itself', () => {
  const {exitCode, stderr} = runWithJson('hook-assertions', [
    'onlyHook.test.js',
  ]);

  expect(stderr).toContain('expect.hasAssertions()');
  expect(exitCode).toBe(1);
});
