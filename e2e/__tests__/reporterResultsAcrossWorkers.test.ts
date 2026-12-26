/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {isJestJasmineRun} from '@jest/test-utils';
import runJest from '../runJest';

const FIXTURE = 'reporter-results-across-workers';

const recordReporterCalls = (
  args: Array<string>,
): Record<string, Array<string>> => {
  const {stdout} = runJest(FIXTURE, ['--silent=false', ...args]);

  return JSON.parse(stdout.split('\n').find(line => line.startsWith('{'))!);
};

const recordInBand = () => recordReporterCalls(['--runInBand']);

// Without cached timings, Jest does not fall back to running in band.
const parallelModes = [
  {args: ['--maxWorkers=2', '--no-cache'], name: 'child processes'},
  {
    args: ['--maxWorkers=2', '--no-cache', '--workerThreads'],
    name: 'worker threads',
  },
];

test.each(parallelModes)(
  'reporters receive the same results from $name as in band',
  ({args}) => {
    expect(recordReporterCalls(args)).toEqual(recordInBand());
  },
);

test('reporters receive the values of a failure', () => {
  const calls = recordInBand()['failures.test.js'].join('\n');

  expect(calls).toContain('map: Map(1) { 1 => { two: 2 } }');
  expect(calls).toContain('nan: NaN');
  expect(calls).toContain('date: 1970-01-01T00:00:00.000Z');
  expect(calls).toContain('regexp: /a/g');
  if (!isJestJasmineRun()) {
    expect(calls).toContain('actual: Map(1) { 1 => NaN }');
  }
});

test.each(parallelModes)(
  'prints the cause of an error thrown while loading a test file in $name',
  ({args}) => {
    const {stderr} = runJest(FIXTURE, ['--reporters=default', ...args]);

    expect(stderr).toMatch(/cannot load[\s\S]+Cause:\s+missing dependency/);
  },
);

test.each(parallelModes)(
  'prints the errors of an `AggregateError` thrown while loading a test file in $name',
  ({args}) => {
    const {stderr} = runJest(FIXTURE, ['--reporters=default', ...args]);

    expect(stderr).toMatch(
      /cannot load any of them[\s\S]+Errors contained in AggregateError:\s+first failure[\s\S]+second failure/,
    );
  },
);
