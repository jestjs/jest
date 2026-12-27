/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {skipSuiteOnJasmine} from '@jest/test-utils';
import {json as runWithJson} from '../runJest';

skipSuiteOnJasmine();

test('fails tests that end before an assertion finished', () => {
  const {json, stderr} = runWithJson('pending-assertions');
  const results = json.testResults[0].assertionResults;

  expect(
    Object.fromEntries(results.map(({status, title}) => [title, status])),
  ).toEqual({
    awaited: 'passed',
    'concurrent, awaited': 'passed',
    'concurrent, not awaited': 'failed',
    'fails after the test': 'failed',
    'not awaited, but finished': 'passed',
    'rejects, never settles': 'failed',
    'resolves, never settles': 'failed',
    returned: 'passed',
    'waits for the late failure': 'passed',
  });
  expect(
    stderr.match(
      /The test ended before this assertion finished\. Add `await` before `expect`, or return the promise\.\n\n.*?> \d+ \| {3}expect\(/gs,
    ),
  ).toHaveLength(4);
});
