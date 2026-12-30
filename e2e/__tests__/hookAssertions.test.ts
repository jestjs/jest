/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {stripVTControlCharacters} from 'node:util';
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
    ['counts beforeEach and afterEach', 'passed', 3],
    ['after afterAll', 'passed', 0],
    ['without assertions', 'failed', 0],
  ]);
});

test('`expect.assertions` in a hook counts the assertions of the hook', () => {
  const {json} = runWithJson('hook-assertions', ['expectingHook.test.js']);

  expect(
    json.testResults[0].assertionResults.map(
      ({failureMessages, status, title}) => [
        title,
        status,
        failureMessages!.map(message =>
          stripVTControlCharacters(message)
            .split('\n')
            .find(line => /^Expected|^Error: from/.test(line)),
        ),
      ],
    ),
  ).toEqual([
    ['has no assertions', 'passed', []],
    ['has one assertion', 'failed', [expect.stringContaining('received zero')]],
    ['has an assertion', 'failed', [expect.stringContaining('at least one')]],
    [
      'shows both errors',
      'failed',
      [
        expect.stringContaining('received zero'),
        expect.stringContaining('at least one'),
      ],
    ],
    ['second hook starts at zero', 'passed', []],
    ['shows only the error', 'failed', ['Error: from the hook']],
    ['after the hook that throws', 'passed', []],
  ]);
});

test('assertions outside of tests and hooks do not count for a test', () => {
  const {json} = runWithJson('hook-assertions', ['outside.test.js']);

  expect(
    json.testResults[0].assertionResults.map(
      ({numPassingAsserts, status, title}) => [
        title,
        status,
        numPassingAsserts,
      ],
    ),
  ).toEqual([
    ['makes no assertion', 'passed', 0],
    ['fails', 'failed', 0],
    ['makes no assertion after the hook', 'passed', 0],
  ]);
});

test('`expect.assertions` in `afterAll` fails the test file', () => {
  const {exitCode, stderr} = runWithJson('hook-assertions', [
    'expectingAfterAll.test.js',
  ]);

  expect(stripVTControlCharacters(stderr)).toContain(
    'Expected two assertions to be called but received one assertion call.',
  );
  expect(exitCode).toBe(1);
});

test('`expect.hasAssertions` needs an assertion in the test itself', () => {
  const {exitCode, stderr} = runWithJson('hook-assertions', [
    'onlyHook.test.js',
  ]);

  expect(stderr).toContain('expect.hasAssertions()');
  expect(exitCode).toBe(1);
});
