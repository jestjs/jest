/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {tmpdir} from 'os';
import * as path from 'path';
import * as fs from 'graceful-fs';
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

test.each(['pkg', '@scope/pkg'])(
  'follows the link to the workspace package %s',
  name => {
    const root = fs.realpathSync.native(
      fs.mkdtempSync(path.join(tmpdir(), 'jest-possible-paths-')),
    );
    try {
      const target = path.join(root, 'packages', 'pkg');
      const link = path.join(root, 'node_modules', name);
      fs.mkdirSync(target, {recursive: true});
      fs.mkdirSync(path.dirname(link), {recursive: true});
      fs.symlinkSync(target, link, 'junction');
      const resolver = new Resolver(ModuleMap.create(root), {
        extensions: ['.js'],
        hasCoreModules: true,
        moduleDirectories: ['node_modules'],
        rootDir: root,
      });

      const test = path.join(root, 'a.test.js');
      expect(resolver.getPossibleModulePaths(test, `${name}/dir/a`)[0]).toBe(
        path.join(target, 'dir', 'a'),
      );
      expect(resolver.getPossibleModulePaths(test, name)[0]).toBe(target);
    } finally {
      fs.rmSync(root, {force: true, recursive: true});
    }
  },
);

test('skips module directories whose links cannot be followed', () => {
  const root = fs.realpathSync.native(
    fs.mkdtempSync(path.join(tmpdir(), 'jest-possible-paths-')),
  );
  try {
    fs.writeFileSync(path.join(root, 'file'), '');
    const circular = path.join(root, 'circular', 'pkg');
    fs.mkdirSync(path.dirname(circular));
    fs.symlinkSync(circular, circular, 'junction');
    const resolver = new Resolver(ModuleMap.create(root), {
      extensions: ['.js'],
      hasCoreModules: true,
      moduleDirectories: ['file', 'circular'],
      rootDir: root,
    });

    expect(
      resolver
        .getPossibleModulePaths(path.join(root, 'a.test.js'), 'pkg/a')
        .slice(0, 2),
    ).toEqual([
      path.join(root, 'file', 'pkg', 'a'),
      path.join(root, 'circular', 'pkg', 'a'),
    ]);
  } finally {
    fs.rmSync(root, {force: true, recursive: true});
  }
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
