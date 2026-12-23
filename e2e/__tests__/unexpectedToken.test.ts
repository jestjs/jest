/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {tmpdir} from 'os';
import * as path from 'path';
import {cleanup, writeFiles} from '../Utils';
import runJest from '../runJest';

const DIR = path.resolve(tmpdir(), 'unexpected-token');

beforeEach(() => cleanup(DIR));
afterEach(() => cleanup(DIR));

test('triggers unexpected token error message for non-JS assets', () => {
  writeFiles(DIR, {
    '.watchmanconfig': '{}',
    'asset.css': '.style {}',
    'package.json': JSON.stringify({jest: {testEnvironment: 'node'}}),
  });

  writeFiles(DIR, {
    '__tests__/asset.test.js':
      "require('../asset.css'); test('asset', () => {});",
  });

  const {stdout, stderr} = runJest(DIR, ['']);

  expect(stdout).toBe('');
  expect(stderr).toMatch(/Jest encountered an unexpected token/);
  expect(stderr).toMatch(/.style \{\}/);
  expect(stderr).toMatch(/Unexpected token ./);
});

test('triggers ERR_REQUIRE_ESM for untranspiled node_modules with ESM syntax', () => {
  writeFiles(DIR, {
    '.watchmanconfig': '{}',
    'node_modules/untranspiled-module': 'import {module} from "some-module"',
    'package.json': JSON.stringify({jest: {testEnvironment: 'node'}}),
  });

  writeFiles(DIR, {
    '__tests__/untranspiledModule.test.js':
      "require('untranspiled-module'); test('untranspiled', () => {});",
  });

  const {stdout, stderr} = runJest(DIR, ['']);

  expect(stdout).toBe('');
  expect(stderr).toMatch(
    /Must use import to load ES Module.*untranspiled-module/,
  );
});

test.each([
  ['only top-level await', 'await Promise.resolve();'],
  ['top-level await in a call', 'console.log(await Promise.resolve());'],
  [
    'top-level await in a call and an export',
    'console.log(await Promise.resolve()); export default 1;',
  ],
  ['top-level await in an array', 'const a = [await Promise.resolve()];'],
  ['top-level for await', 'for await (const x of []) {}'],
  [
    'top-level await and an export',
    "const {a} = await import('a'); export default a;",
  ],
  ['import.meta in a variable named jest', 'const jest = import.meta.jest;'],
  [
    'a redeclared CommonJS variable',
    "const __dirname = 'x'; export default __dirname;",
  ],
])('triggers ERR_REQUIRE_ESM for a module with %s', (_name, source) => {
  writeFiles(DIR, {
    '.watchmanconfig': '{}',
    '__tests__/untranspiledModule.test.js':
      "require('untranspiled-module'); test('untranspiled', () => {});",
    'node_modules/untranspiled-module/index.js': source,
    'package.json': JSON.stringify({jest: {testEnvironment: 'node'}}),
  });

  const {stderr} = runJest(DIR, ['']);

  expect(stderr).toMatch(
    /Must use import to load ES Module.*untranspiled-module/,
  );
});

test('triggers ERR_REQUIRE_ESM for a manual mock with ESM syntax', () => {
  writeFiles(DIR, {
    '.watchmanconfig': '{}',
    '__mocks__/mocked-module.js': 'export default 1;',
    '__tests__/manualMock.test.js':
      "jest.mock('mocked-module'); require('mocked-module'); test('manual mock', () => {});",
    'node_modules/mocked-module/index.js': 'module.exports = 1;',
    'package.json': JSON.stringify({
      jest: {testEnvironment: 'node', transform: {}},
    }),
  });

  const {stderr} = runJest(DIR, ['']);

  expect(stderr).toMatch(
    /Must use import to load ES Module.*__mocks__.mocked-module/,
  );
});

test('reports the syntax error of a CommonJS variable that is declared twice', () => {
  writeFiles(DIR, {
    '.watchmanconfig': '{}',
    '__tests__/declaredTwice.test.js':
      "require('declared-twice'); test('declared twice', () => {});",
    'node_modules/declared-twice/index.js':
      'const require = 1; const require = 2;',
    'package.json': JSON.stringify({jest: {testEnvironment: 'node'}}),
  });

  const {stderr} = runJest(DIR, ['']);

  expect(stderr).toMatch(/Identifier 'require' has already been declared/);
  expect(stderr).not.toMatch(/Must use import to load ES Module/);
});

test('reports the syntax error of an await in a function that is not async', () => {
  writeFiles(DIR, {
    '.watchmanconfig': '{}',
    '__tests__/missingAsync.test.js':
      "require('missing-async'); test('missing async', () => {});",
    'node_modules/missing-async/index.js':
      'module.exports = function load() { await Promise.resolve(); };',
    'package.json': JSON.stringify({jest: {testEnvironment: 'node'}}),
  });

  const {stderr} = runJest(DIR, ['']);

  expect(stderr).toMatch(/await is only valid in async functions/);
  expect(stderr).not.toMatch(/Must use import to load ES Module/);
});

test('reports the syntax error of a required CommonJS-marked file with ESM syntax', () => {
  writeFiles(DIR, {
    '.watchmanconfig': '{}',
    '__tests__/commonjsMarked.test.js':
      "require('commonjs-marked'); test('commonjs marked', () => {});",
    'node_modules/commonjs-marked/index.js': 'export const a = 1;',
    'node_modules/commonjs-marked/package.json': JSON.stringify({
      type: 'commonjs',
    }),
    'package.json': JSON.stringify({jest: {testEnvironment: 'node'}}),
  });

  const {stderr} = runJest(DIR, ['']);

  expect(stderr).toMatch(/Unexpected token 'export'/);
  expect(stderr).not.toMatch(/Must use import to load ES Module/);
});

test('does not trigger unexpected token error message for regular syntax errors', () => {
  writeFiles(DIR, {
    '.watchmanconfig': '{}',
    'faulty.js': 'import {module from "some-module"',
    'faulty2.js': 'const name = {first: "Name" second: "Second"}',
    'package.json': JSON.stringify({
      jest: {
        testEnvironment: 'node',
        transform: {'\\.js$': require.resolve('babel-jest')},
      },
    }),
  });

  writeFiles(DIR, {
    '__tests__/faulty.test.js':
      "require('../faulty'); test('faulty', () => {});",
    '__tests__/faulty2.test.js':
      "require('../faulty2'); test('faulty2', () => {});",
  });

  const {stdout, stderr} = runJest(DIR, ['']);

  expect(stdout).toBe('');
  expect(stderr).not.toMatch(/Jest encountered an unexpected token/);
});
