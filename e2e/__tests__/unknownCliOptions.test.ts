/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import runJest from '../runJest';

test.each([
  ['--foo', 'foo'],
  ['--foo=1', 'foo'],
  ['--no-foo', 'foo'],
  ['--foo.bar=1', 'foo'],
  ['--foo-bar=1', 'foo-bar'],
  ['-iz', 'z'],
  // `yargs` only changes dashes, so these set nothing.
  ['--coverage_threshold={}', 'coverage_threshold'],
  ['--Coverage', 'Coverage'],
])('rejects %s', (arg, name) => {
  const {exitCode, stderr} = runJest('each', [arg]);

  expect(stderr).toContain(`Unrecognized option "${name}".`);
  expect(exitCode).toBe(1);
});

test.each([
  '--test-timeout=100',
  '--no-cache',
  '--coverage-threshold={}',
  '-i',
  // A config option that `--help` doesn't list.
  '--workerIdleMemoryLimit=1GB',
])('accepts %s', arg => {
  const {exitCode, stdout} = runJest('each', [arg, '--listTests']);

  expect(stdout).toContain('success.test.js');
  expect(exitCode).toBe(0);
});
