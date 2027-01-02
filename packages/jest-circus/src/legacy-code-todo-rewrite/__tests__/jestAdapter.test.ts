/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {afterEach, expect, jest, test} from '@jest/globals';
import type {JestEnvironment} from '@jest/environment';
import {createEmptyTestResult} from '@jest/test-result';
import {makeGlobalConfig, makeProjectConfig} from '@jest/test-utils';
import type Runtime from 'jest-runtime';
import jestAdapter from '../jestAdapter';

afterEach(() => {
  jest.restoreAllMocks();
});

test.each([
  ['CommonJS', false],
  ['ESM', true],
])('records when loading a %s test file finished', async (_, esm) => {
  let now = 1000;
  let transformTime = 7;
  jest.spyOn(Date, 'now').mockImplementation(() => now);
  const files: Record<string, [time: number, transformTime: number]> = {
    '/file.test.js': [100, 20],
    '/serializer.js': [5, 2],
    '/setup.js': [10, 1],
  };
  const load = (path: string) => {
    now += files[path][0];
    transformTime += files[path][1];
  };

  const initializer = {
    initialize: async ({
      localRequire,
    }: {
      localRequire: (path: string) => unknown;
    }) => {
      now += 50;
      localRequire('/serializer.js');
      localRequire('/serializer.js');
      now += 50;
      return {
        globals: {beforeEach: () => {}},
        snapshotState: {
          getUncheckedCount: () => 0,
          getUncheckedKeys: () => [],
          save: () => ({deleted: false}),
        },
      };
    },
    runAndTransformResultsToJestFormat: async ({
      onRunEnd,
      setupAfterEnvPerfStats,
    }: {
      onRunEnd: () => void;
      setupAfterEnvPerfStats: object;
    }) => {
      now += 1000;
      transformTime += 300;
      onRunEnd();
      now += 1000;
      transformTime += 4000;
      const result = createEmptyTestResult();
      return {
        ...result,
        perfStats: {...result.perfStats, ...setupAfterEnvPerfStats},
      };
    },
  };
  const runtime = {
    getTransformTime: () => transformTime,
    requireInternalModule: () => initializer,
    requireModule: load,
    setGlobalsForRuntime: () => {},
    unstable_importModule: async (path: string) => {
      await Promise.resolve();
      load(path);
    },
    unstable_shouldLoadAsEsm: () => esm,
  };

  const {perfStats} = await jestAdapter(
    makeGlobalConfig(),
    makeProjectConfig({setupFilesAfterEnv: ['/setup.js']}),
    {} as JestEnvironment,
    runtime as unknown as Runtime,
    '/file.test.js',
  );

  expect(perfStats).toMatchObject({
    loadSnapshotSerializersEnd: 1060,
    loadSnapshotSerializersStart: 1050,
    loadSnapshotSerializersTransformTime: 4,
    loadTestFileEnd: 1220,
    loadTestFileStart: 1120,
    loadTestFileTransformTime: 20,
    runTestsEnd: 2220,
    runTestsStart: 1220,
    runTestsTransformTime: 300,
    setupAfterEnvEnd: 1120,
    setupAfterEnvStart: 1110,
    setupAfterEnvTransformTime: 1,
  });
});
