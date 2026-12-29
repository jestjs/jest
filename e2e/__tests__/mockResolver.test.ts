/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'path';
import runJest from '../runJest';

describe('Custom mock resolver', () => {
  it.each(['js', 'mjs'])('finds manual mocks using .%s', ext => {
    const {exitCode, stderr, stdout} = runJest('mock-resolver', [
      `--mockResolver=<rootDir>/mockResolver.${ext}`,
      '--coverage',
      '--coverageReporters=text',
    ]);

    expect(stderr).toMatch('Tests:       2 passed, 2 total');
    expect(stdout).toMatch('user.js');
    expect(stdout).not.toMatch('mocks');
    expect(exitCode).toBe(0);
  });

  it('finds the tests related to a mock', () => {
    const {stdout} = runJest('mock-resolver', [
      '--listTests',
      '--findRelatedTests',
      path.join('mocks', 'user.js'),
    ]);

    expect(stdout).toMatch('mocked.test.js');
  });
});
