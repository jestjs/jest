/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import runJest from '../runJest';

test('invokes async function exported from `setupFiles` module', () => {
  const result = runJest('setup-files');
  expect(result.exitCode).toBe(0);
});

test('tears the environment down when a setup file throws', () => {
  const {exitCode, stderr} = runJest('setup-files-error', ['--runInBand'], {
    timeout: 30_000,
  });
  expect(stderr).toContain('setup file failed');
  expect(stderr.match(/environment torn down/g)).toHaveLength(1);
  expect(exitCode).toBe(1);
});

test('reports the error of the setup file when the teardown fails too', () => {
  const {exitCode, stderr} = runJest('setup-files-error', ['--runInBand'], {
    env: {TEARDOWN_ERROR: 'true'},
    timeout: 30_000,
  });
  expect(stderr).toContain('setup file failed');
  expect(stderr).not.toContain('teardown failed');
  expect(exitCode).toBe(1);
});
