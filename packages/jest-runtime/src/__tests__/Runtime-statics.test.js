/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 */

import * as path from 'node:path';
import {makeProjectConfig} from '@jest/test-utils';
import HasteMap from 'jest-haste-map';
import Runtime from '../';

jest.mock('jest-haste-map');

describe('Runtime statics', () => {
  const projectConfig = makeProjectConfig({
    cacheDirectory: '/tmp',
    haste: {},
    modulePathIgnorePatterns: ['/root/ignore-1', '/root/ignore-2'],
    watchPathIgnorePatterns: ['/watch-root/ignore-1'],
  });
  const options = {};

  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('Runtime.createHasteMap passes correct ignore files to HasteMap', async () => {
    await Runtime.createHasteMap(projectConfig, options);
    expect(HasteMap.create).toHaveBeenCalledWith(
      expect.objectContaining({
        ignorePattern: /\/root\/ignore-1|\/root\/ignore-2/,
      }),
    );
  });

  test('Runtime.createHasteMap passes correct ignore files to HasteMap in watch mode', async () => {
    await Runtime.createHasteMap(projectConfig, {...options, watch: true});
    expect(HasteMap.create).toHaveBeenCalledWith(
      expect.objectContaining({
        ignorePattern:
          /\/root\/ignore-1|\/root\/ignore-2|\/watch-root\/ignore-1/,
        watch: true,
      }),
    );
  });

  test('Runtime.createHasteMap ignores a cache directory inside rootDir', async () => {
    const rootDir = path.normalize('/root');
    const cacheDirectory = path.join(rootDir, 'cache (1)');
    await Runtime.createHasteMap(
      {
        ...projectConfig,
        cacheDirectory,
        modulePathIgnorePatterns: [],
        rootDir,
      },
      options,
    );
    const {ignorePattern} = HasteMap.create.mock.lastCall[0];
    expect(ignorePattern.test(cacheDirectory + path.sep)).toBe(true);
    expect(ignorePattern.test(path.join(cacheDirectory, 'file.js'))).toBe(true);
    expect(
      ignorePattern.test(path.join(`${cacheDirectory}-utils`, 'a.js')),
    ).toBe(false);
    expect(
      ignorePattern.test(
        path.join(rootDir, 'packages', cacheDirectory, 'a.js'),
      ),
    ).toBe(false);
    expect(ignorePattern.test(path.join(rootDir, 'file.js'))).toBe(false);
  });

  test('Runtime.createHasteMap passes no ignore pattern when nothing is ignored', async () => {
    await Runtime.createHasteMap(
      {...projectConfig, modulePathIgnorePatterns: []},
      options,
    );
    expect(HasteMap.create).toHaveBeenCalledWith(
      expect.objectContaining({ignorePattern: undefined}),
    );
  });

  describe('Runtime.getHasteMapId', () => {
    const id = Runtime.getHasteMapId(projectConfig);

    test('is the id that Runtime.createHasteMap passes to HasteMap', async () => {
      await Runtime.createHasteMap(projectConfig, options);
      expect(HasteMap.create).toHaveBeenCalledWith(
        expect.objectContaining({id}),
      );

      await Runtime.createHasteMap(projectConfig, {...options, watch: true});
      expect(HasteMap.create).toHaveBeenLastCalledWith(
        expect.objectContaining({
          id: Runtime.getHasteMapId(projectConfig, true),
        }),
      );
    });

    test('is the same for projects that only differ in how they run tests', () => {
      expect(
        Runtime.getHasteMapId({
          ...projectConfig,
          displayName: {color: 'white', name: 'other'},
          id: 'other',
          moduleNameMapper: [['^a$', 'b']],
          testEnvironment: 'jsdom',
          testMatch: ['**/*.dom.js'],
          transform: [['\\.js$', 'babel-jest', {}]],
        }),
      ).toBe(id);
    });

    test.each([
      ['cacheDirectory', {cacheDirectory: '/other'}],
      ['dependencyExtractor', {dependencyExtractor: '/extractor.js'}],
      ['moduleFileExtensions', {moduleFileExtensions: ['ts']}],
      ['modulePathIgnorePatterns', {modulePathIgnorePatterns: ['/other']}],
      ['rootDir', {rootDir: '/other'}],
      ['roots', {roots: ['/other']}],
      ['haste.computeSha1', {haste: {computeSha1: true}}],
      ['haste.enableSymlinks', {haste: {enableSymlinks: true}}],
      ['haste.forceNodeFilesystemAPI', {haste: {forceNodeFilesystemAPI: true}}],
      ['haste.hasteImplModulePath', {haste: {hasteImplModulePath: '/impl.js'}}],
      ['haste.platforms', {haste: {platforms: ['web']}}],
      ['haste.retainAllFiles', {haste: {retainAllFiles: true}}],
      ['haste.throwOnModuleCollision', {haste: {throwOnModuleCollision: true}}],
    ])('is different when %s differs', (_name, overrides) => {
      expect(Runtime.getHasteMapId({...projectConfig, ...overrides})).not.toBe(
        id,
      );
    });

    test('is the id of the project with a custom haste map', () => {
      const haste = {hasteMapModulePath: '/map.js'};

      expect(Runtime.getHasteMapId({...projectConfig, haste, id: 'a'})).toBe(
        'a',
      );
    });

    test('only depends on watchPathIgnorePatterns in watch mode', () => {
      const other = {...projectConfig, watchPathIgnorePatterns: ['/other']};

      expect(Runtime.getHasteMapId(other)).toBe(id);
      expect(Runtime.getHasteMapId(other, true)).not.toBe(
        Runtime.getHasteMapId(projectConfig, true),
      );
    });
  });
});
