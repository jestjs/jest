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
    // Without the cache, this runs first, because it is the largest.
    '__tests__/a.test.js': `
      test('a1', () => { throw new Error('a1'); });
      test('a2', () => { throw new Error('a2'); });
    `,
    '__tests__/b.test.js': "test('b', () => { throw new Error('b'); });",
    '__tests__/c.test.js': "test('c', () => { throw new Error('c'); });",
    'package.json': '{}',
  });
});

afterAll(() => cleanup(DIR));

test.each([
  [['--bail'], 'Test Suites: 1 failed, 1 of 3 total'],
  // The number is for tests, not files.
  [['--bail=2'], 'Test Suites: 1 failed, 1 of 3 total'],
  [['--bail=3'], 'Test Suites: 2 failed, 2 of 3 total'],
  [['--bail', '3'], 'Test Suites: 2 failed, 2 of 3 total'],
  [['-ib3'], 'Test Suites: 2 failed, 2 of 3 total'],
  [['--bail=3', '--bail'], 'Test Suites: 1 failed, 1 of 3 total'],
  [['--bail=0'], 'Test Suites: 3 failed, 3 total'],
  [['--bail=1', '--no-bail'], 'Test Suites: 3 failed, 3 total'],
])('%j', (args, summary) => {
  const {exitCode, stderr} = runJest(DIR, [
    '--runInBand',
    '--no-cache',
    ...args,
  ]);

  expect(stderr).toContain(summary);
  expect(exitCode).toBe(1);
});

test('keeps the path pattern after the number', () => {
  const {exitCode, stdout} = runJest(DIR, ['--bail=2', 'false']);

  expect(stdout).toContain('Pattern: false - 0 matches');
  expect(exitCode).toBe(1);
});

test.each(['--bail=oops', '--bail.foo=1', '-b-1'])(
  'prints an error without a stack trace for %s',
  arg => {
    const {exitCode, stderr} = runJest(DIR, [arg]);

    expect(stderr).toMatch(
      /The --bail option must be a number, true or false, but received ".*"\.\s*$/,
    );
    expect(stderr).not.toContain('takeBailCount');
    expect(exitCode).toBe(1);
  },
);

test('prints the help next to an invalid value', () => {
  const {exitCode, stdout} = runJest(DIR, ['--bail=oops', '--help']);

  expect(stdout).toContain('Usage: ');
  expect(exitCode).toBe(0);
});
