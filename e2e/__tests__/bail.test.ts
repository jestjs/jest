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

const DIR = path.resolve(tmpdir(), 'bail-count');

beforeEach(() => {
  cleanup(DIR);
  writeFiles(DIR, {
    '__tests__/a.test.js': "test('a', () => { throw new Error('a'); });",
    '__tests__/b.test.js': "test('b', () => { throw new Error('b'); });",
    '__tests__/c.test.js': "test('c', () => { throw new Error('c'); });",
    'package.json': '{}',
  });
});

afterAll(() => cleanup(DIR));

test.each([
  [['--bail'], 'Test Suites: 1 failed, 1 of 3 total'],
  [['--bail=2'], 'Test Suites: 2 failed, 2 of 3 total'],
  [['--bail', '2'], 'Test Suites: 2 failed, 2 of 3 total'],
  [['-ib2'], 'Test Suites: 2 failed, 2 of 3 total'],
  [['--bail=2', '--bail'], 'Test Suites: 1 failed, 1 of 3 total'],
  [['--bail=0'], 'Test Suites: 3 failed, 3 total'],
  [['--bail=1', '--no-bail'], 'Test Suites: 3 failed, 3 total'],
])('%j', (args, summary) => {
  const {exitCode, stderr} = runJest(DIR, ['--runInBand', ...args]);

  expect(stderr).toContain(summary);
  expect(exitCode).toBe(1);
});

test('keeps the path pattern after the number', () => {
  const {exitCode, stdout} = runJest(DIR, ['--bail=2', 'false']);

  expect(stdout).toContain('Pattern: false - 0 matches');
  expect(exitCode).toBe(1);
});
