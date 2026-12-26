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

const DIR = path.resolve(tmpdir(), 'jest_detect_leaks_failed_test_test');

beforeEach(() => cleanup(DIR));
afterAll(() => cleanup(DIR));

test('a failed test does not retain the environment', () => {
  writeFiles(DIR, {
    '__tests__/a.test.js': `
      test('fails', () => {
        expect(1).toBe(2);
      });
    `,
    'package.json': JSON.stringify({jest: {testEnvironment: 'node'}}),
    'reporter.js': `
      module.exports = class {
        onTestFileResult(test, {testResults}) {
          for (const {failureDetails} of testResults) {
            console.log(failureDetails[0].stack);
          }
        }
      };
    `,
  });

  const {exitCode, stderr, stdout} = runJest(DIR, [
    '--detect-leaks',
    '--runInBand',
    '--reporters=default',
    '--reporters=<rootDir>/reporter.js',
  ]);

  expect(stderr).toContain('Expected: 2');
  expect(stderr).not.toContain('Your test suite is leaking memory');
  expect(stdout).toContain('a.test.js:2');
  expect(exitCode).toBe(1);
});

test('the values of a failed test do not retain the environment', () => {
  writeFiles(DIR, {
    '__tests__/a.test.js': `
      test.each([
        ['function', () => {}],
        ['getter', {get value() { return 1; }}],
        ['symbol key', {[Symbol('key')]: {}}],
      ])('fails with a %s', (_name, value) => {
        expect(value).toBe(2);
      });
    `,
    'package.json': JSON.stringify({jest: {testEnvironment: 'node'}}),
  });

  const {exitCode, stderr} = runJest(DIR, ['--detect-leaks', '--runInBand']);

  expect(stderr).toContain('Tests:       3 failed, 3 total');
  expect(stderr).not.toContain('Your test suite is leaking memory');
  expect(exitCode).toBe(1);
});
