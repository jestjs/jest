/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {spawnSync} from 'node:child_process';
import {skipSuiteOnJasmine} from '@jest/test-utils';
import {json as runWithJson} from '../runJest';

skipSuiteOnJasmine();

test('fails tests that end before an assertion finished', () => {
  const {json, stderr} = runWithJson('pending-assertions');
  const results = json.testResults[0].assertionResults;

  expect(
    Object.fromEntries(results.map(({status, title}) => [title, status])),
  ).toEqual({
    'async matcher after resolves, never settles': 'failed',
    'async matcher, never settles': 'failed',
    awaited: 'passed',
    'concurrent, awaited': 'passed',
    'concurrent, not awaited': 'failed',
    'fails after the test': 'failed',
    'not awaited, but finished': 'passed',
    'rejects, never settles': 'failed',
    'resolves, never settles': 'failed',
    returned: 'passed',
    'unusual promise, never settles': 'failed',
    'unusual promise, throws': 'passed',
    'waits for the late failure': 'passed',
  });
  expect(
    stderr.match(
      /The test ended before this assertion finished\. Add `await` before `expect`, or return the promise\.\n\n.*?> \d+ \| {3}expect\(/gs,
    ),
  ).toHaveLength(7);
});

test('blames only the test that made the assertion', () => {
  const {json} = runWithJson('pending-assertions-owner');
  const results = json.testResults[0].assertionResults;

  expect(results.map(({status, title}) => [title, status])).toEqual([
    ['starts an assertion that never settles', 'failed'],
    ['settles its promise', 'passed'],
    ['starts an assertion that fails', 'failed'],
    ['lets it fail', 'passed'],
    [
      'starts assertions that pass, and one that fails without throwing',
      'failed',
    ],
    ['does not count them', 'passed'],
    ['starts an async matcher', 'failed'],
    ['does not count the async matcher', 'passed'],
    ['starts an async matcher after resolves', 'failed'],
    ['does not count the async matcher after resolves', 'passed'],
    ['async matcher after resolves, awaited', 'passed'],
    ['async matcher after rejects fails', 'failed'],
    ['failures that the test handles', 'passed'],
    ['async matcher after resolves, not awaited, but finished', 'passed'],
  ]);
});

test('does not count an assertion of an earlier attempt for a retry', () => {
  const {json} = runWithJson('pending-assertions-retry');
  const [{failureMessages, invocations, status}] =
    json.testResults[0].assertionResults;

  expect(status).toBe('failed');
  expect(invocations).toBe(2);
  expect(failureMessages[0]).toContain('expect.hasAssertions()');
});

test('works when a setup file loaded an older version of `expect`', () => {
  const {json} = runWithJson('pending-assertions-old-expect');
  const results = json.testResults[0].assertionResults;

  expect(results.map(({status, title}) => [title, status])).toEqual([
    ['never settles', 'failed'],
    ['matcher', 'passed'],
    ['resolves', 'passed'],
  ]);
});

test('does not keep assertions when `expect` runs without Jest', () => {
  const {stdout} = spawnSync(
    process.execPath,
    [
      '-e',
      `const {expect} = require(${JSON.stringify(require.resolve('expect'))});
      expect(new Promise(() => {})).resolves.toBe(1);
      process.stdout.write(String(expect.getState().pendingAssertions));`,
    ],
    {encoding: 'utf8'},
  );

  expect(stdout).toBe('undefined');
});
