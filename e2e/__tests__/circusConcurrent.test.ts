/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
import {skipSuiteOnJasmine} from '@jest/test-utils';
import runJest, {json as runWithJson} from '../runJest';

skipSuiteOnJasmine();

jest.retryTimes(3);

describe('all passing', () => {
  it('runs the correct number of tests', () => {
    const {json, exitCode} = runWithJson('circus-concurrent', [
      'concurrent.test.js',
    ]);

    expect(exitCode).toBe(0);
    expect(json.numTotalTests).toBe(12);
    expect(json.numPassedTests).toBe(12);
    expect(json.numFailedTests).toBe(0);
    expect(json.numPendingTests).toBe(0);
  });

  it('runs the tests in the correct order', () => {
    const {stdout} = runJest('circus-concurrent', ['concurrent.test.js']);
    expect(stdout).toMatchSnapshot();
  });
});

describe('with skip', () => {
  it('runs the correct number of tests', () => {
    const {json, exitCode} = runWithJson('circus-concurrent', [
      'concurrent-skip.test.js',
    ]);

    expect(exitCode).toBe(0);
    expect(json.numTotalTests).toBe(10);
    expect(json.numPassedTests).toBe(6);
    expect(json.numFailedTests).toBe(0);
    expect(json.numPendingTests).toBe(4);
  });

  it('runs the tests in the correct order', () => {
    const {stdout} = runJest('circus-concurrent', ['concurrent-skip.test.js']);
    expect(stdout).toMatchSnapshot();
  });
});

describe('with only', () => {
  it('runs the correct number of tests', () => {
    const {json, exitCode} = runWithJson('circus-concurrent', [
      'concurrent-only.test.js',
    ]);

    expect(exitCode).toBe(0);
    expect(json.numTotalTests).toBe(10);
    expect(json.numPassedTests).toBe(3);
    expect(json.numFailedTests).toBe(0);
    expect(json.numPendingTests).toBe(7);
  });

  it('runs the tests in the correct order', () => {
    const {stdout} = runJest('circus-concurrent', ['concurrent-only.test.js']);
    expect(stdout).toMatchSnapshot();
  });
});

describe('test scope tracking with test.concurrent', () => {
  it('allows lazy require() and jest timer helpers while a sibling concurrent test finished', () => {
    const {json, exitCode} = runWithJson('circus-concurrent', [
      'concurrent-lazy-require.test.js',
    ]);

    expect(exitCode).toBe(0);
    expect(json.numTotalTests).toBe(3);
    expect(json.numPassedTests).toBe(3);
    expect(json.numFailedTests).toBe(0);
  });

  it('allows dynamic import() while a sibling concurrent test finished', () => {
    const {json, exitCode} = runWithJson(
      'circus-concurrent',
      ['concurrent-lazy-import.test.mjs', '--transform={}'],
      {nodeOptions: '--experimental-vm-modules --no-warnings'},
    );

    expect(exitCode).toBe(0);
    expect(json.numTotalTests).toBe(2);
    expect(json.numPassedTests).toBe(2);
    expect(json.numFailedTests).toBe(0);
  });

  it('still rejects require() after all concurrent tests finish, even after a failing beforeEach', () => {
    const {exitCode, stderr} = runJest('circus-concurrent', [
      'concurrent-late-require-after-hook-failure.test.js',
      '--waitForUnhandledRejections',
    ]);

    expect(exitCode).toBe(1);
    expect(stderr).toContain(
      'ReferenceError: You are trying to `require` a file outside of the scope of the test code.',
    );
  });
});
