/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {tmpdir} from 'node:os';
import * as path from 'node:path';
import {cleanup, writeFiles} from '../Utils';
import runJest from '../runJest';

const DIR = path.resolve(tmpdir(), 'coverage-collection-error');

beforeEach(() => cleanup(DIR));
afterAll(() => cleanup(DIR));

const run = (untestedFile: string, ...args: Array<string>) => {
  writeFiles(DIR, {
    '__tests__/a.test.js': "test('a', () => {});",
    'package.json': JSON.stringify({
      jest: {collectCoverageFrom: ['src/*.js'], testEnvironment: 'node'},
    }),
    'src/one.js': untestedFile,
    'src/two.js': 'module.exports = 2;',
  });
  return runJest(DIR, ['--coverage', '--coverageReporters=text', ...args]);
};

test.each(['--runInBand', '--maxWorkers=2'])(
  'fails if coverage cannot be collected from an untested file with %s',
  flag => {
    const {exitCode, stderr, stdout} = run('const = 1;', flag);

    expect(stderr).toMatch(/Failed to collect coverage from .*one\.js/);
    expect(stderr).toContain('Tests:       1 passed, 1 total');
    expect(stdout).toContain('two.js');
    expect(exitCode).toBe(1);
  },
);

test('passes if coverage can be collected from every file', () => {
  const {exitCode, stderr} = run('module.exports = 1;');

  expect(stderr).not.toContain('Failed to collect coverage');
  expect(exitCode).toBe(0);
});
