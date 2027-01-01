/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'path';
import {ModuleMap} from 'jest-haste-map';
import Resolver from '../resolver';
import type {ResolverConfig} from '../types';

const rootDir = path.resolve('/jest-possible-paths');
const file = (...parts: Array<string>) => path.join(rootDir, ...parts);
const from = file('src', 'from.js');

const find = (moduleName: string, options: Partial<ResolverConfig> = {}) =>
  new Resolver(ModuleMap.create(rootDir), {
    extensions: ['.js'],
    hasCoreModules: true,
    moduleDirectories: ['lib'],
    rootDir,
    ...options,
  }).getPossibleModulePaths(from, moduleName);

test('resolves relative and absolute names', () => {
  expect(find('./a')).toEqual([file('src', 'a')]);
  expect(find('../a/')).toEqual([file('a')]);
  expect(find(file('b'))).toEqual([file('b')]);
});

test('looks for bare names in module directories and module paths', () => {
  expect(find('pkg/a').slice(0, 2)).toEqual([
    file('src', 'lib', 'pkg', 'a'),
    file('lib', 'pkg', 'a'),
  ]);
  expect(find('a', {modulePaths: [file('shared')]}).at(-1)).toBe(
    file('shared', 'a'),
  );
});

describe('with moduleNameMapper', () => {
  const moduleNameMapper = [
    {moduleName: file('mapped', '$1'), regex: /^@\/(.*)$/},
    {moduleName: [file('one'), file('two')], regex: /^\.\/both$/},
  ];

  test('uses the mapped paths', () => {
    expect(find('@/a', {moduleNameMapper})).toEqual([file('mapped', 'a')]);
    expect(find('./both', {moduleNameMapper})).toEqual([
      file('one'),
      file('two'),
    ]);
  });

  test('uses the name itself if no mapping matches', () => {
    expect(find('./a', {moduleNameMapper})).toEqual([file('src', 'a')]);
  });
});
