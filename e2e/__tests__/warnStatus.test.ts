/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'path';
import {isJestJasmineRun} from '@jest/test-utils';
import {extractSummary} from '../Utils';
import runJest, {json as runWithJson} from '../runJest';

const dir = path.resolve(__dirname, '../warn-status');

test('prints warnings like failures, but does not fail the run', () => {
  const {exitCode, stderr} = runJest(dir, ['warning.test.js']);
  const {rest, summary} = extractSummary(stderr);

  expect(exitCode).toBe(0);
  expect(`${rest}\n\n${summary}`).toMatchSnapshot();
});

test('fails the run when there are also failures', () => {
  const {exitCode, stderr} = runJest(dir, ['error.test.js']);
  const {rest, summary} = extractSummary(stderr);

  expect(exitCode).toBe(1);
  expect(`${rest}\n\n${summary}`).toMatchSnapshot();
});

test('includes warnings in the JSON output', () => {
  const {exitCode, json} = runWithJson(dir, [
    'clean.test.js',
    'warning.test.js',
  ]);

  expect(exitCode).toBe(0);
  expect(json).toMatchObject({
    numFailedTestSuites: 0,
    numFailedTests: 0,
    numPassedTestSuites: 2,
    numPassedTests: 1,
    numTotalTests: 2,
    numWarnTests: 1,
    success: true,
  });

  const warning = json.testResults.find(({name}) =>
    name.endsWith('warning.test.js'),
  );
  expect(warning).toMatchObject({
    assertionResults: [
      {
        failureMessages: ['Unexpected console statement'],
        status: 'warn',
        title: 'Unexpected console statement',
      },
    ],
    message: '  warning: Unexpected console statement\n',
    status: 'passed',
  });
});

test('does not change the JSON output when there are no warnings', () => {
  const {exitCode, json} = runWithJson(dir, ['clean.test.js']);

  expect(exitCode).toBe(0);
  expect(json.numTotalTests).toBe(1);
  expect(json).not.toHaveProperty('numWarnTests');
});

test('the agent reporter prints warnings', () => {
  const {exitCode, stderr} = runJest(dir, [
    'clean.test.js',
    'warning.test.js',
    '--reporters=agent',
  ]);

  expect(exitCode).toBe(0);
  expect(stderr).toContain('WARN __tests__/warning.test.js');
  expect(stderr).toContain('warning: Unexpected console statement');
  expect(stderr).not.toContain('PASS');
});

// `JEST_JASMINE` replaces the `testRunner` of the fixture
(isJestJasmineRun() ? test.skip : test)(
  'supports warnings from a custom `testRunner`',
  () => {
    const {exitCode, stderr} = runJest(dir, [
      'warning.test.js',
      '--runner=jest-runner',
      '--testRunner=<rootDir>/testRunner.js',
    ]);

    expect(exitCode).toBe(0);
    expect(stderr).toContain('WARN __tests__/warning.test.js');
    expect(stderr).toContain('warning: Unexpected console statement');
  },
);
