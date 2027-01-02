/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {tmpdir} from 'os';
import * as path from 'path';
import {makeProjectConfig} from '@jest/test-utils';
import type {Config} from '@jest/types';
import {type IHasteFS, ModuleMap} from 'jest-haste-map';
import Resolver from 'jest-resolve';
import {buildSnapshotResolver} from 'jest-snapshot';
import {DependencyResolver} from '../index';

const maxWorkers = 1;
let dependencyResolver: DependencyResolver;
let runtimeContextResolver: Resolver;
let config: Config.ProjectConfig;
const cases: Record<string, (path: string) => boolean> = {
  fancyCondition: path => path.length > 10,
  testRegex: path => /.test.js$/.test(path),
};
const filter = (path: string) =>
  Object.keys(cases).every(key => cases[key](path));

beforeEach(async () => {
  const Runtime = (require('jest-runtime') as typeof import('jest-runtime'))
    .default;
  config = makeProjectConfig({
    cacheDirectory: path.resolve(tmpdir(), 'jest-resolve-dependencies-test'),
    moduleDirectories: ['node_modules'],
    moduleNameMapper: [['^\\$asdf/(.*)$', '<rootDir>/$1']],
    /**
     * `rootDir` must be an absolute path
     * @See https://github.com/jestjs/jest/blob/76632c6ec3f56708ec5781158972a295d0cc9332/packages/jest-haste-map/src/lib/fast_path.ts#L19-L25
     */
    rootDir: process.cwd(),
    roots: ['./packages/jest-resolve-dependencies'],
  });
  const runtimeContext = await Runtime.createContext(config, {
    maxWorkers,
    watchman: false,
  });

  runtimeContextResolver = runtimeContext.resolver;
  dependencyResolver = new DependencyResolver(
    runtimeContext.resolver,
    runtimeContext.hasteFS,
    await buildSnapshotResolver(config),
  );
});

test('resolves no dependencies for non-existent path', () => {
  const resolved = dependencyResolver.resolve('/non/existent/path');
  expect(resolved).toHaveLength(0);
});

test('resolves dependencies for existing path', () => {
  const resolved = dependencyResolver.resolve(
    path.resolve(__dirname, '__fixtures__', 'file.js'),
  );
  expect(resolved).toEqual([
    expect.stringContaining('jest-resolve-dependencies'),
    expect.stringContaining('jest-regex-util'),
  ]);
});

test('includes the mocks of dependencies as dependencies', () => {
  const resolved = dependencyResolver.resolve(
    path.resolve(__dirname, '__fixtures__/hasMocked/file.test.js'),
  );

  expect(resolved).toEqual([
    expect.stringContaining(path.join('hasMocked', 'file.js')),
    expect.stringContaining(path.join('hasMocked', '__mocks__', 'file.js')),
    expect.stringContaining(path.join('__mocks__', 'fake-node-module.js')),
  ]);
});

test('resolves dependencies for scoped packages', () => {
  const resolved = dependencyResolver.resolve(
    path.resolve(__dirname, '__fixtures__', 'scoped.js'),
  );
  expect(resolved).toEqual([
    expect.stringContaining(path.join('@myorg', 'pkg')),
  ]);
});

test('resolves no inverse dependencies for empty paths set', () => {
  const paths = new Set<string>();
  const resolved = dependencyResolver.resolveInverse(paths, filter);
  expect(resolved).toHaveLength(0);
});

test('resolves no inverse dependencies for set of non-existent paths', () => {
  const paths = new Set(['/non/existent/path', '/another/one']);
  const resolve = jest.spyOn(dependencyResolver, 'resolve');
  const resolved = dependencyResolver.resolveInverse(paths, filter);
  expect(resolved).toHaveLength(0);
  expect(resolve).not.toHaveBeenCalled();
});

test('resolves inverse dependencies for existing path', () => {
  const paths = new Set([path.resolve(__dirname, '__fixtures__/file.js')]);
  const resolved = dependencyResolver.resolveInverse(paths, filter);
  expect(resolved).toEqual([
    expect.stringContaining(
      path.join('__tests__', '__fixtures__', 'file.test.js'),
    ),
  ]);
});

test('resolves inverse dependencies of mock', () => {
  const paths = new Set([
    path.resolve(__dirname, '__fixtures__/hasMocked/__mocks__/file.js'),
  ]);
  const resolved = dependencyResolver.resolveInverse(paths, filter);

  expect(resolved).toEqual([
    expect.stringContaining(
      path.join('__tests__/__fixtures__/hasMocked/file.test.js'),
    ),
  ]);
});

test('resolves inverse dependencies from available snapshot', () => {
  const paths = new Set([
    path.resolve(__dirname, '__fixtures__/file.js'),
    path.resolve(__dirname, '__fixtures__/__snapshots__/related.test.js.snap'),
  ]);
  const resolved = dependencyResolver.resolveInverse(paths, filter);
  expect(resolved).toEqual(
    expect.arrayContaining([
      expect.stringContaining(
        path.join('__tests__', '__fixtures__', 'file.test.js'),
      ),
      expect.stringContaining(
        path.join('__tests__', '__fixtures__', 'related.test.js'),
      ),
    ]),
  );
});

test('resolves dependencies correctly when dependency resolution fails', () => {
  jest.spyOn(runtimeContextResolver, 'resolveModule').mockImplementation(() => {
    throw new Error('resolveModule has failed');
  });
  jest.spyOn(runtimeContextResolver, 'getMockModule').mockImplementation(() => {
    throw new Error('getMockModule has failed');
  });

  const resolved = dependencyResolver.resolve(
    path.resolve(__dirname, '__fixtures__', 'file.test.js'),
  );

  expect(resolved).toEqual([]);
});

test('resolves dependencies correctly when mock dependency resolution fails', () => {
  jest.spyOn(runtimeContextResolver, 'getMockModule').mockImplementation(() => {
    throw new Error('getMockModule has failed');
  });

  const resolved = dependencyResolver.resolve(
    path.resolve(__dirname, '__fixtures__', 'file.test.js'),
  );

  expect(resolved).toEqual([
    expect.stringContaining(path.join('__tests__', '__fixtures__', 'file.js')),
  ]);
});

describe('deleted files', () => {
  const rootDir = path.resolve('/jest-deleted-files');
  const file = (name: string) => path.resolve(rootDir, name);
  const existing = path.join(__dirname, '__fixtures__', 'file.js');
  const isTest = (name: string) => name.endsWith('.test.js');

  async function createResolver(
    graph: Record<string, Array<string>>,
    resolver?: string,
  ) {
    const files = new Map(
      Object.entries(graph).map(([name, imports]) => [file(name), imports]),
    );
    const hasteFS: IHasteFS = {
      exists: name => files.has(name),
      getAbsoluteFileIterator: () => files.keys(),
      getAllFiles: () => Array.from(files.keys()),
      getDependencies: name => files.get(name) ?? null,
      getModuleName: () => null,
      getSize: () => 0,
      matchFiles: () => [],
      matchFilesWithGlob: () => new Set(),
    };
    const config = makeProjectConfig({id: 'deleted-files', rootDir});
    return new DependencyResolver(
      new Resolver(ModuleMap.create(rootDir), {
        extensions: ['.js', '.ts'],
        hasCoreModules: true,
        moduleDirectories: ['node_modules'],
        moduleNameMapper: [
          {moduleName: file('mapped/$1'), regex: /^@\/(.*)$/},
          {moduleName: '$1', regex: /^(\.\/typed)\.js$/},
          {
            moduleName: [file('first'), file('second')],
            regex: /^both$/,
          },
        ],
        modulePaths: [file('shared')],
        resolver,
        rootDir,
      }),
      hasteFS,
      await buildSnapshotResolver(config),
    );
  }

  async function find(
    graph: Record<string, Array<string>>,
    deleted: Array<string>,
  ) {
    const dependencyResolver = await createResolver(graph);
    return dependencyResolver
      .resolveInverse(new Set(deleted.map(file)), isTest)
      .map(name => path.relative(rootDir, name).split(path.sep).join('/'))
      .sort();
  }

  test.each([
    ['./gone', 'gone.js'],
    ['./gone.js', 'gone.js'],
    ['./gone', 'gone/index.ts'],
    ['./gone/', 'gone/index.js'],
    ['@/gone', 'mapped/gone.js'],
    ['./typed.js', 'typed.ts'],
    ['gone', 'shared/gone.js'],
    ['both', 'second.js'],
  ])('an unresolved import of %s depends on deleted %s', async (name, gone) => {
    expect(await find({'a.test.js': [name]}, [gone])).toEqual(['a.test.js']);
  });

  test('follows dependents of the importing module', async () => {
    expect(
      await find(
        {
          'a.test.js': [existing],
          [path.relative(rootDir, existing)]: [file('gone')],
        },
        ['gone.js'],
      ),
    ).toEqual(['a.test.js']);
  });

  // Guards against treating every unresolved import as one of a deleted file.
  test('ignores unresolved imports of other files', async () => {
    expect(
      await find(
        {
          'a.test.js': ['./other', './gone.js', 'types-only', 'node:fs'],
          'b.test.js': ['./dir'],
        },
        ['gone.ts', 'dir/other.js'],
      ),
    ).toEqual([]);
  });

  // Guards against matching an import that found another file.
  test('ignores imports that still resolve', async () => {
    expect(
      await find({'a.test.js': [existing]}, [
        path.relative(rootDir, existing).replace(/\.js$/, '.ts'),
      ]),
    ).toEqual([]);
  });

  test('adds one dependency for an import that matches several files', async () => {
    const dependencyResolver = await createResolver({'a.test.js': ['both']});
    const deletedFiles = new Set([file('first.js'), file('second.js')]);
    expect(
      dependencyResolver.resolveInverseModuleMap(deletedFiles, isTest),
    ).toEqual([{dependencies: [file('first.js')], file: file('a.test.js')}]);
  });

  test('still selects a changed test next to a deleted file', async () => {
    const dependencyResolver = await createResolver({'a.test.js': []});
    expect(
      dependencyResolver.resolveInverse(
        new Set([file('a.test.js'), file('gone.js')]),
        isTest,
      ),
    ).toEqual([file('a.test.js')]);
  });

  // Guards against running a test that no longer exists.
  test('does not select a deleted test', async () => {
    expect(await find({'a.test.js': []}, ['b.test.js'])).toEqual([]);
  });

  test('a deleted snapshot selects its test', async () => {
    const dependencyResolver = await createResolver({
      'a.test.js': [],
      'b.test.js': [],
    });
    const resolve = jest.spyOn(dependencyResolver, 'resolve');
    const deletedFiles = new Set([file('__snapshots__/a.test.js.snap')]);
    expect(dependencyResolver.resolveInverse(deletedFiles, isTest)).toEqual([
      file('a.test.js'),
    ]);
    // Subclasses can override `resolve`.
    expect(resolve).toHaveBeenCalled();
  });

  // Guards against building the graph for a test that no longer exists.
  test('a snapshot deleted with its test needs no search', async () => {
    const dependencyResolver = await createResolver({'a.test.js': []});
    const resolve = jest.spyOn(dependencyResolver, 'resolve');
    const deletedFiles = new Set([file('__snapshots__/b.test.js.snap')]);
    expect(dependencyResolver.resolveInverse(deletedFiles, isTest)).toEqual([]);
    expect(resolve).not.toHaveBeenCalled();
  });

  test('matches imports that a custom resolver rejects', async () => {
    const dependencyResolver = await createResolver(
      {'a.test.js': ['./gone'], 'b.test.js': ['virtual:module']},
      path.join(__dirname, '__fixtures__', 'rejectingResolver.js'),
    );
    const deletedFiles = new Set([file('gone.js')]);
    expect(dependencyResolver.resolveInverse(deletedFiles, isTest)).toEqual([
      file('a.test.js'),
    ]);
  });
});
