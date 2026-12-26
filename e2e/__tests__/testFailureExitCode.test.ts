/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {spawnSync} from 'child_process';
import {tmpdir} from 'os';
import * as path from 'path';
import * as fs from 'graceful-fs';
import {cleanup, writeFiles} from '../Utils';
import runJest from '../runJest';

const DIR = path.resolve(tmpdir(), 'test-failure-exit-code-test');

beforeEach(() => cleanup(DIR));
afterAll(() => cleanup(DIR));

test('exits with a specified code when test fail', () => {
  writeFiles(DIR, {
    '__tests__/test.test.js': "test('test', () => { expect(1).toBe(2); });",
    'package.json': JSON.stringify({
      jest: {testEnvironment: 'node', testFailureExitCode: 99},
    }),
  });

  let {exitCode} = runJest(DIR);
  expect(exitCode).toBe(99);

  ({exitCode} = runJest(DIR, ['--testFailureExitCode', '77']));
  expect(exitCode).toBe(77);

  writeFiles(DIR, {
    '__tests__/test.test.js': "test('test', () => { expect(1).toBe(2); });",
    'package.json': JSON.stringify({
      jest: {testEnvironment: 'node'},
    }),
  });
  ({exitCode} = runJest(DIR));
  expect(exitCode).toBe(1);
});

test('bail writes coverage and tears down once with redirected stdout', () => {
  writeFiles(DIR, {
    'fail.test.js': "test('fails', () => expect(1).toBe(2));",
    'package.json': JSON.stringify({
      jest: {
        collectCoverageFrom: ['untested.js'],
        coverageReporters: ['json-summary'],
        globalTeardown: '<rootDir>/teardown.js',
        testFailureExitCode: 77,
      },
    }),
    'teardown.js': `
      module.exports = () => require('fs').appendFileSync('calls', 'teardown');
    `,
    'untested.js': 'module.exports = 42;',
  });

  const stdout = fs.openSync(path.join(DIR, 'stdout'), 'w');
  try {
    const {status} = spawnSync(
      process.execPath,
      [
        path.resolve(__dirname, '../../packages/jest-cli/bin/jest.js'),
        '--bail',
        '--coverage',
        '--runInBand',
      ],
      {cwd: DIR, stdio: ['ignore', stdout, 'pipe']},
    );
    expect(status).toBe(77);
  } finally {
    fs.closeSync(stdout);
  }
  expect(fs.readFileSync(path.join(DIR, 'calls'), 'utf8')).toBe('teardown');
  const summary = path.join(DIR, 'coverage', 'coverage-summary.json');
  expect(fs.readFileSync(summary, 'utf8')).toContain('untested.js');
});

test('exits with a specified code when bailing from a failed test', () => {
  writeFiles(DIR, {
    '__tests__/test.test.js': "test('test', () => { expect(1).toBe(2); });",
    '__tests__/test2.test.js': "test('test2', () => { expect(1).toBe(2); });",
    'package.json': JSON.stringify({
      jest: {testEnvironment: 'node', testFailureExitCode: 99},
    }),
  });

  let {exitCode} = runJest(DIR, ['--bail']);
  expect(exitCode).toBe(99);

  ({exitCode} = runJest(DIR, ['--bail', '--testFailureExitCode', '77']));
  expect(exitCode).toBe(77);

  writeFiles(DIR, {
    '__tests__/test.test.js': "test('test', () => { expect(1).toBe(2); });",
    '__tests__/test2.test.js': "test('test2', () => { expect(1).toBe(2); });",
    'package.json': JSON.stringify({
      jest: {testEnvironment: 'node'},
    }),
  });
  ({exitCode} = runJest(DIR));
  expect(exitCode).toBe(1);
});
