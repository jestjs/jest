/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {isJestJasmineRun} from '@jest/test-utils';
import {json as runWithJson} from '../runJest';
import {extractSummary} from '../Utils';

const testOnCircus = isJestJasmineRun() ? test.skip : test;
const testOnJasmine = isJestJasmineRun() ? test : test.skip;

testOnCircus.each([
  ['in band', ['--runInBand', '--no-cache']],
  // Without the timings of an earlier run, Jest uses workers and prints no
  // estimated time.
  ['in workers', ['--maxWorkers=2', '--no-cache']],
])('reports where the time went %s', (_, args) => {
  const {exitCode, json, stderr} = runWithJson('time-breakdown', args);

  expect(exitCode).toBe(0);
  expect(json.testResults).toHaveLength(2);
  for (const {timeBreakdown} of json.testResults) {
    expect(timeBreakdown).toEqual({
      environment: expect.any(Number),
      import: expect.any(Number),
      setup: expect.any(Number),
      tests: expect.any(Number),
    });
    // The `setup` method of the environment waits 500 ms, and each of the other
    // phases 20 ms. The margins allow for a clock adjustment.
    expect(timeBreakdown!.environment).toBeGreaterThanOrEqual(450);
    expect(timeBreakdown!.import).toBeGreaterThanOrEqual(15);
    expect(timeBreakdown!.setup).toBeGreaterThanOrEqual(15);
    expect(timeBreakdown!.tests).toBeGreaterThanOrEqual(15);
  }

  expect(stderr).toMatch(/^Time: +\d+(\.\d+)? s \([a-z]+ \d+%.*\)$/m);
  expect(extractSummary(stderr).summary).toContain(
    'Time:        <<REPLACED>>\nRan all test suites.',
  );
});

// Guards against a breakdown for a runner that doesn't record the times.
testOnJasmine('leaves out the breakdown with jest-jasmine2', () => {
  const {exitCode, json, stderr} = runWithJson('time-breakdown');

  expect(exitCode).toBe(0);
  expect(json.testResults[0]).not.toHaveProperty('timeBreakdown');
  expect(stderr).toMatch(/^Time: +\d+(\.\d+)? s(, estimated \d+ s)?$/m);
});
