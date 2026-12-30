/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import path from 'node:path';
import runJest, {type RunJestResult} from '../runJest';
import {runYarnInstall} from '../Utils';

const getLog = (result: RunJestResult) =>
  result.stdout.split('\n', 2)[1].trim();

describe.each(['v26', 'v27'])('jsdom %s', version => {
  const dir = path.resolve(__dirname, '../custom-jsdom-version', version);

  beforeEach(() => {
    runYarnInstall(dir);
  });

  it('should work with custom jsdom version', () => {
    const result = runJest(dir, ['env.test.js']);
    expect(result.exitCode).toBe(0);
    expect(getLog(result)).toBe('WINDOW');
  });

  it('should report an uncaught error once', () => {
    const result = runJest(dir, ['uncaughtError.test.js']);
    expect(result.exitCode).toBe(0);
  });

  it('should pass on the user agent', () => {
    const result = runJest(dir, ['userAgent.test.js']);
    expect(result.exitCode).toBe(0);
  });
});
