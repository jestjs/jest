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
      transform: expect.any(Number),
    });
    // The `setup` method of the environment takes 1000 s, and loading the test
    // framework 10,000 s, which no phase includes.
    expect(timeBreakdown!.environment).toBeGreaterThanOrEqual(1_000_000);
    expect(timeBreakdown!.environment).toBeLessThan(2_000_000);
    // After the tests, the environment takes another 1000 s to finish.
    expect(timeBreakdown!.tests).toBeLessThan(1_000_000);
    // Each of these phases waits 20 ms. The margin allows for a clock adjustment.
    expect(timeBreakdown!.import).toBeGreaterThanOrEqual(15);
    expect(timeBreakdown!.setup).toBeGreaterThanOrEqual(15);
    expect(timeBreakdown!.tests).toBeGreaterThanOrEqual(15);
    expect(timeBreakdown!.transform).toBeGreaterThanOrEqual(15);
  }
  // Each transform waits 20 ms. The first test file also has to transform the
  // setup file and a module that it imports.
  expect(
    Math.max(
      ...json.testResults.map(({timeBreakdown}) => timeBreakdown!.transform),
    ),
  ).toBeGreaterThanOrEqual(50);

  expect(stderr).toMatch(/^Time: +\d+(\.\d+)? s \([a-z]+ \d+%.*\)$/m);
  expect(extractSummary(stderr).summary).toContain(
    'Time:        <<REPLACED>>\nRan all test suites.',
  );
});

testOnCircus(
  'works with a custom runtime that does not measure transforms',
  () => {
    const {exitCode, json} = runWithJson('time-breakdown', [
      '--no-cache',
      '--runtime=<rootDir>/oldRuntime.js',
    ]);

    expect(exitCode).toBe(0);
    for (const {timeBreakdown} of json.testResults) {
      expect(timeBreakdown!.transform).toBe(0);
      expect(timeBreakdown!.import).toBeGreaterThanOrEqual(15);
    }
  },
);

// Guards against a breakdown for a runner that doesn't record the times.
testOnJasmine('leaves out the breakdown with jest-jasmine2', () => {
  const {exitCode, json, stderr} = runWithJson('time-breakdown');

  expect(exitCode).toBe(0);
  expect(json.testResults[0]).not.toHaveProperty('timeBreakdown');
  expect(stderr).toMatch(/^Time: +\d+(\.\d+)? s(, estimated \d+ s)?$/m);
});
