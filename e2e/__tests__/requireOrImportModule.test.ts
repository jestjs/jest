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

const DIR = path.resolve(tmpdir(), 'require-or-import-module-test');

beforeEach(() => cleanup(DIR));
afterAll(() => cleanup(DIR));

test('fails for an ES module without a default export', () => {
  writeFiles(DIR, {
    '__tests__/test.js': "test('passes', () => {});",
    'package.json': JSON.stringify({jest: {reporters: ['./reporter.mjs']}}),
    'reporter.mjs': 'export class Reporter {}',
  });

  const {exitCode, stderr} = runJest(DIR);

  expect(stderr).toMatch(
    /Failed to load ESM at .*reporter\.mjs - did you use a default export\?/,
  );
  expect(exitCode).toBe(1);
});

test('loads the named exports of an ES module resolver', () => {
  writeFiles(DIR, {
    '__tests__/test.js':
      "test('passes', () => expect(require('anything')).toBe('mapped'));",
    'mapped.js': "module.exports = 'mapped';",
    'package.json': JSON.stringify({
      jest: {resolver: './resolver.mjs', testEnvironment: 'node'},
    }),
    'resolver.mjs': `
      import {fileURLToPath} from 'node:url';
      export const sync = (request, options) =>
        request === 'anything'
          ? fileURLToPath(new URL('mapped.js', import.meta.url))
          : options.defaultResolver(request, options);
    `,
  });

  expect(runJest(DIR)).toHaveProperty('exitCode', 0);
});
