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
  const load = (path: string) => {
    now += path === '/setup.js' ? 10 : 100;
    transformTime += path === '/setup.js' ? 1 : 20;
  };

  const initializer = {
    initialize: async () => ({
      globals: {beforeEach: () => {}},
      snapshotState: {
        getUncheckedCount: () => 0,
        getUncheckedKeys: () => [],
        save: () => ({deleted: false}),
      },
    }),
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
    loadTestFileEnd: 1110,
    loadTestFileStart: 1010,
    loadTestFileTransformTime: 20,
    runTestsEnd: 2110,
    runTestsStart: 1110,
    runTestsTransformTime: 300,
    setupAfterEnvEnd: 1010,
    setupAfterEnvStart: 1000,
    setupAfterEnvTransformTime: 1,
  });
});
