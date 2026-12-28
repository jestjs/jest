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

const DIR = path.resolve(tmpdir(), 'process-exit-code');

beforeEach(() => cleanup(DIR));
afterAll(() => cleanup(DIR));

it('prints stack trace pointing to process.exit call', () => {
  const {stderr} = runJest('process-exit');

  expect(stderr).toMatchSnapshot();
});

describe.each([['--runInBand'], ['--maxWorkers=2']])('with %s', workers => {
  test.each([
    ['process.exit(0)'],
    ['process.exit()'],
    ["require('process').exit(0)"],
  ])('a test that calls `%s` cannot pass the run', code => {
    writeFiles(DIR, {
      '__tests__/exits.test.js': `test('exits', () => { ${code}; });`,
      '__tests__/passes.test.js': "test('passes', () => {});",
      'package.json': '{}',
    });

    const {exitCode} = runJest(DIR, [workers]);

    expect(exitCode).toBe(1);
  });
});

test('keeps an exit code that is not 0', () => {
  writeFiles(DIR, {
    '__tests__/exits.test.js': "test('exits', () => { process.exit(3); });",
    'package.json': '{}',
  });

  expect(runJest(DIR, ['--runInBand']).exitCode).toBe(3);
});

test('`--bail` keeps a configured exit code of 0', () => {
  writeFiles(DIR, {
    '__tests__/fails.test.js': "test('fails', () => { throw new Error(); });",
    'package.json': '{}',
  });

  const {exitCode} = runJest(DIR, [
    '--runInBand',
    '--bail',
    '--testFailureExitCode=0',
  ]);

  expect(exitCode).toBe(0);
});

test('exiting after the tests are done can still pass', () => {
  writeFiles(DIR, {
    '__tests__/passes.test.js': "test('passes', () => {});",
    'package.json': JSON.stringify({
      jest: {globalTeardown: '<rootDir>/teardown.js'},
    }),
    'teardown.js': 'module.exports = () => process.exit(0);',
  });

  expect(runJest(DIR, ['--runInBand']).exitCode).toBe(0);
});
