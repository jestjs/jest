/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {skipSuiteOnJasmine} from '@jest/test-utils';
import runJest from '../runJest';

skipSuiteOnJasmine();

test('removes its process error listeners when a test file throws while loading', () => {
  const {exitCode, stdout} = runJest('circus-load-failure', [
    '--runInBand',
    '__tests__/throws.test.js',
  ]);

  expect(exitCode).toBe(1);
  expect(stdout).toContain('uncaughtException: 0');
  expect(stdout).toContain('unhandledRejection: 0');
  expect(stdout).toContain('rejectionHandled: 0');
});

test('does not crash when a promise rejects before the test file throws', () => {
  const {exitCode, stderr, stdout} = runJest('circus-load-failure', [
    '--runInBand',
    '__tests__/rejectsAndThrows.test.js',
  ]);

  expect(exitCode).toBe(1);
  expect(stdout).toContain('unhandledRejection: 0');
  expect(stderr).not.toContain('rejected while loading the test file');
});

test.each([
  ['an error that is its own cause', 'throwsSelfCause', ['first error']],
  [
    'errors that cause each other',
    'throwsCauseCycle',
    ['first error', 'second error'],
  ],
])('reports %s when a test file throws', (_, testFile, messages) => {
  const {exitCode, stderr} = runJest(
    'circus-load-failure',
    ['--runInBand', `__tests__/${testFile}.test.js`, '--reporters=default'],
    {timeout: 30_000},
  );

  expect(exitCode).toBe(1);
  for (const message of messages) {
    expect(stderr).toContain(message);
  }
  expect(stderr).toContain('[Circular cause]');
});
