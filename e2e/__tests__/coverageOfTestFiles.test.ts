/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import runJest from '../runJest';

function getCoverage(args: Array<string>) {
  const {exitCode, stdout} = runJest('coverage-of-test-files', args);

  expect(exitCode).toBe(0);
  return stdout.trim().split('\n').sort();
}

test.each([
  ['child processes', []],
  ['worker threads', ['--workerThreads']],
])('reporters get the same coverage from %s as in band', (_name, args) => {
  const coverage = getCoverage(['--runInBand']);

  expect(coverage).toHaveLength(3);
  expect(coverage.join(',')).toContain('"name":"sign"');
  expect(coverage.join(',')).not.toContain('changed');
  // One of the 2 workers runs at least 2 of the 3 test files. The memory limit
  // keeps Jest from running fast tests in band.
  expect(
    getCoverage(['--maxWorkers=2', '--workerIdleMemoryLimit=2GB', ...args]),
  ).toEqual(coverage);
});
