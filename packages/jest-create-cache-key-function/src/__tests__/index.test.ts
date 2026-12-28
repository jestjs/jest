/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import {interopRequireDefault} from 'jest-util';

const defaultOptions = {
  config: {},
  configString: '{}',
  instrument: false,
  supportsDynamicImport: false,
  supportsExportNamespaceFrom: false,
  supportsStaticESM: false,
  supportsTopLevelAwait: false,
};

let NODE_ENV: string;
let BABEL_ENV: string;

beforeEach(() => {
  NODE_ENV = process.env.NODE_ENV;
  process.env.NODE_ENV = 'test';
  BABEL_ENV = process.env.BABEL_ENV;
  process.env.BABEL_ENV = 'test';
  Object.defineProperty(process, 'platform', {
    value: 'linux',
  });
});

afterEach(() => {
  process.env.NODE_ENV = NODE_ENV;
  process.env.BABEL_ENV = BABEL_ENV;
});

test('creation of a cache key', () => {
  const createCacheKeyFunction = interopRequireDefault(
    require('../index'),
  ).default;
  const createCacheKey = createCacheKeyFunction([], ['value']);
  const hashA = createCacheKey('test', 'test.js', defaultOptions);
  const hashB = createCacheKey('test code;', 'test.js', defaultOptions);
  const hashC = createCacheKey('test', 'test.js', {
    ...defaultOptions,
    instrument: true,
  });

  expect(hashA).toHaveLength(32);
  expect(hashA).not.toEqual(hashB);
  expect(hashA).not.toEqual(hashC);
});

test.each([
  'supportsDynamicImport',
  'supportsExportNamespaceFrom',
  'supportsStaticESM',
  'supportsTopLevelAwait',
])('%s changes the key', flag => {
  const createCacheKeyFunction = interopRequireDefault(
    require('../index'),
  ).default;
  const createCacheKey = createCacheKeyFunction([], ['value']);
  const without = createCacheKey('test', 'test.js', defaultOptions);
  const withFlag = createCacheKey('test', 'test.js', {
    ...defaultOptions,
    [flag]: true,
  });

  expect(without).not.toEqual(withFlag);
});

test('the project config changes the key', () => {
  const createCacheKeyFunction = interopRequireDefault(
    require('../index'),
  ).default;
  const createCacheKey = createCacheKeyFunction([], ['value']);
  const before = createCacheKey('test', 'test.js', {
    ...defaultOptions,
    configString: JSON.stringify({transform: [['x', 't', {target: 'es5'}]]}),
  });
  const after = createCacheKey('test', 'test.js', {
    ...defaultOptions,
    configString: JSON.stringify({transform: [['x', 't', {target: 'es2020'}]]}),
  });

  expect(before).not.toEqual(after);
});

test('the path inside `rootDir` changes the key', () => {
  const createCacheKeyFunction = interopRequireDefault(
    require('../index'),
  ).default;
  const createCacheKey = createCacheKeyFunction([], ['value']);
  const keyOf = (rootDir: string, file: string) =>
    createCacheKey('test', path.join(rootDir, file), {
      ...defaultOptions,
      config: {rootDir},
    });

  expect(keyOf('/a', 'test.js')).toEqual(keyOf('/b', 'test.js'));
  expect(keyOf('/a', 'test.js')).not.toEqual(keyOf('/a', 'other.js'));
});

test('creation of a cache key on win32', () => {
  Object.defineProperty(process, 'platform', {
    value: 'win32',
  });
  const createCacheKeyFunction = interopRequireDefault(
    require('../index'),
  ).default;
  const createCacheKey = createCacheKeyFunction([], ['value']);
  const hashA = createCacheKey('test', 'test.js', defaultOptions);

  expect(hashA).toHaveLength(16);
});
