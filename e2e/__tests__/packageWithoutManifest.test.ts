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

const DIR = path.resolve(tmpdir(), 'jest-package-without-manifest');

beforeEach(() => cleanup(DIR));
afterAll(() => cleanup(DIR));

test('loads a package without a package.json as CommonJS in an ESM project', () => {
  writeFiles(DIR, {
    'a.test.cjs': `
      test('loads', () => {
        expect(require('no-manifest')).toBe(17);
      });
    `,
    'node_modules/no-manifest/index.js': 'module.exports = 17;',
    'package.json': JSON.stringify({
      jest: {
        testEnvironment: 'node',
        testMatch: ['**/*.test.cjs'],
        transform: {},
      },
      type: 'module',
    }),
  });

  const {exitCode, stderr} = runJest(DIR, [], {
    nodeOptions: '--experimental-vm-modules --no-warnings',
  });

  expect(stderr).toContain('1 passed');
  expect(exitCode).toBe(0);
});
