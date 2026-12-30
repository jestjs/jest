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

test.each([{args: ['--ci=false']}, {args: ['--ci', '--forbidOnly=false']}])(
  'allows `.only` with $args',
  ({args}) => {
    const {exitCode, stderr} = runJest('forbid-only', args);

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
