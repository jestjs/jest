/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {skipSuiteOnJasmine} from '@jest/test-utils';
import {extractSummary} from '../Utils';
import runJest, {json as runWithJson} from '../runJest';

skipSuiteOnJasmine();

const ERROR = '`.only` is not allowed in this run';

test.each(['testOnly', 'eachOnly', 'describeOnly'])(
  'fails a file with `.only` in CI: %s',
  file => {
    const {exitCode, stderr} = runJest('forbid-only', ['--ci', file]);

    expect(exitCode).toBe(1);
    expect(extractSummary(stderr).rest).toMatchSnapshot();
  },
);

test('passes a file without `.only` in CI', () => {
  expect(runJest('forbid-only', ['--ci', 'noOnly']).exitCode).toBe(0);
});

test('still runs the focused test, so its own failure shows too', () => {
  const {json} = runWithJson('forbid-only', ['--ci', 'testOnly']);

  expect(json).toMatchObject({
    numFailedTestSuites: 1,
    numPassedTests: 1,
    numPendingTests: 1,
  });
});

test.each([{args: []}, {args: ['--verbose']}])(
  'shows the error when the run skips every test with $args',
  ({args}) => {
    const {exitCode, stderr} = runJest('forbid-only', [
      '--ci',
      '--testNamePattern=not focused|no such test',
      ...args,
      'describeOnly',
      'testOnly',
    ]);

    expect(exitCode).toBe(1);
    expect(stderr).toContain('FAIL __tests__/testOnly.test.js');
    expect(stderr).toContain('FAIL __tests__/describeOnly.test.js');
    expect(stderr.split(ERROR)).toHaveLength(3);
    expect(stderr).toContain('Test Suites: 2 failed, 2 total');
  },
);

test('counts a file as failed when the run skips every test', () => {
  const {json} = runWithJson('forbid-only', [
    '--ci',
    '--testNamePattern=no such test',
    'testOnly',
  ]);

  expect(json).toMatchObject({
    numFailedTestSuites: 1,
    numPendingTestSuites: 0,
    numPendingTests: 2,
    success: false,
  });
  expect(json.testResults[0].status).toBe('failed');
  expect(json.testResults[0].message).toContain(ERROR);
});

test('keeps the error of a focused test that fails', () => {
  const {exitCode, stderr} = runJest('forbid-only', ['--ci', 'failing']);

  expect(exitCode).toBe(1);
  expect(stderr).toContain("cannot both take a 'done' callback and return");
  expect(stderr).toContain(ERROR);
});

test.each([{args: ['--ci=false']}, {args: ['--ci', '--forbidOnly=false']}])(
  'allows `.only` with $args',
  ({args}) => {
    const {exitCode, stderr} = runJest('forbid-only', [...args, 'Only.test']);

    expect(exitCode).toBe(0);
    expect(stderr).not.toContain(ERROR);
  },
);

test('works outside of CI', () => {
  const {exitCode, stderr} = runJest('forbid-only', [
    '--ci=false',
    '--forbidOnly',
    'testOnly',
  ]);

  expect(exitCode).toBe(1);
  expect(stderr).toContain(ERROR);
});
