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

describe('expect.assertions', () => {
  it('passes when each concurrent test meets its own assertion budget, including duplicate titles', () => {
    const {json, exitCode} = runWithJson('circus-concurrent', [
      'concurrent-assertions.test.js',
    ]);

    expect(exitCode).toBe(0);
    expect(json.numTotalTests).toBe(7);
    expect(json.numPassedTests).toBe(7);
    expect(json.numFailedTests).toBe(0);
    expect(
      json.testResults[0].assertionResults.filter(
        result => result.fullName === 'same title',
      ),
    ).toHaveLength(2);
  });

  it('fails only the concurrent test that exceeded its assertion budget', () => {
    const {json, exitCode, stderr} = runWithJson('circus-concurrent', [
      'concurrent-assertions-fail.test.js',
    ]);

    expect(exitCode).toBe(1);
    expect(json.numTotalTests).toBe(2);
    expect(json.numPassedTests).toBe(1);
    expect(json.numFailedTests).toBe(1);
    expect(stderr).toMatch(
      /Expected one assertion to be called but received two assertion calls/,
    );
    expect(json.testResults[0].assertionResults).toEqual(
      expect.arrayContaining([
        expect.objectContaining({status: 'passed', title: 'ok sibling'}),
        expect.objectContaining({
          status: 'failed',
          title: 'too many assertions',
        }),
      ]),
    );
  });

  it('fails only the concurrent test without assertions if a `beforeEach` hook calls `expect.hasAssertions()`', () => {
    const {json, exitCode, stderr} = runWithJson('circus-concurrent', [
      'concurrent-has-assertions-hook.test.js',
    ]);

    expect(exitCode).toBe(1);
    expect(json.numTotalTests).toBe(2);
    expect(json.numPassedTests).toBe(1);
    expect(json.numFailedTests).toBe(1);
    expect(stderr).toMatch(
      /Expected at least one assertion to be called but received none/,
    );
    expect(json.testResults[0].assertionResults).toEqual(
      expect.arrayContaining([
        expect.objectContaining({status: 'failed', title: 'no assertions'}),
        expect.objectContaining({status: 'passed', title: 'ok sibling'}),
      ]),
    );
  });
});

describe('reset options', () => {
  it('does not reset mocks and modules while concurrent tests run', () => {
    const {json, exitCode} = runWithJson('circus-concurrent', [
      'concurrent-reset-options.test.js',
      '--clearMocks',
      '--maxConcurrency=5',
      '--resetMocks',
      '--resetModules',
      '--restoreMocks',
    ]);

    expect(exitCode).toBe(0);
    expect(json.numTotalTests).toBe(7);
    expect(json.numPassedTests).toBe(7);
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
