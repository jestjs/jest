/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {tmpdir} from 'node:os';
import * as path from 'node:path';
import {skipSuiteOnJasmine} from '@jest/test-utils';
import {cleanup, writeFiles} from '../Utils';
import runJest from '../runJest';

skipSuiteOnJasmine();

const DIR = path.resolve(tmpdir(), 'invalid-timeouts');

beforeEach(() => cleanup(DIR));
afterAll(() => cleanup(DIR));

test.each([
  ["jest.setTimeout('5s');"],
  ["test('a', () => {}, {timeout: 5000});"],
  ["test.concurrent('a', async () => {}, '5s');"],
  ["test.failing('a', () => {}, '5s');"],
  ["test.each([[1]])('a', () => {}, '5s');"],
  ["test.failing.each([[1]])('a %i', () => {}, '5s');"],
  ["beforeEach(() => {}, '5s');"],
  ["afterAll(() => {}, '5s');"],
])('%s fails and points to the call', code => {
  writeFiles(DIR, {
    '__tests__/a.test.js': `\n${code}\ntest('passes', () => {});\n`,
    'package.json': '{}',
  });

  const {exitCode, stderr} = runJest(DIR);

  expect(stderr).toContain('Invalid timeout, a value of type');
  expect(stderr).toContain('a.test.js:1:');
  expect(exitCode).toBe(1);
});

test('valid timeouts pass', () => {
  writeFiles(DIR, {
    '__tests__/a.test.js': `
      jest.setTimeout(4000);
      beforeAll(() => {}, 3000);
      test('a', () => {}, 2000);
      test('b', () => {}, undefined);
    `,
    'package.json': '{}',
  });

  expect(runJest(DIR).exitCode).toBe(0);
});
