/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import runJest from '../runJest';

test('rejects a boolean option with another value', () => {
  const {exitCode, stderr} = runJest('each', ['--ci=1']);

  // Like other invalid options, after the help and without a stack trace.
  expect(stderr).toMatch(
    /\n\nThe --ci option must be true or false, but received "1"\.$/,
  );
  expect(exitCode).toBe(1);
});

test('prints the help with an invalid boolean option', () => {
  const {exitCode, stderr, stdout} = runJest('each', ['--help', '--ci=1']);

  expect(stdout).toContain('Usage: ');
  expect(stderr).toBe('');
  expect(exitCode).toBe(0);
});
