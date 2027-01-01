/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {performance} from 'node:perf_hooks';
import type {WriteStream} from 'node:tty';
import {CustomConsole} from '@jest/console';
import type {TestContext} from '@jest/test-result';
import type {Config} from '@jest/types';
import type {IHasteMap} from 'jest-haste-map';
import Runtime from 'jest-runtime';
import {createDirectory} from 'jest-util';
import createContext from './lib/createContext';
import pruneUnusedCaches from './lib/pruneUnusedCaches';

type ContextsAndHasteMaps = {
  contexts: Array<TestContext>;
  /** One per project. Projects that share a haste map have the same instance. */
  hasteMapInstances: Array<IHasteMap>;
};

export default async function buildContextsAndHasteMaps(
  configs: Array<Config.ProjectConfig>,
  globalConfig: Config.GlobalConfig,
  outputStream: WriteStream,
): Promise<ContextsAndHasteMaps> {
  performance.mark('jest/buildContextsAndHasteMaps:start');
  const watch = globalConfig.watch || globalConfig.watchAll;
  // Projects that need the same haste map share one.
  const hasteMapKeys = configs.map((config, index) =>
    config.haste.hasteMapModulePath
      ? String(index)
      : `${Runtime.getHasteMapId(config, watch)}-${config.cache}`,
  );
  const maxWorkers = Math.max(
    1,
    Math.floor(globalConfig.maxWorkers / new Set(hasteMapKeys).size),
  );
  const hasteMaps = new Map<string, Promise<IHasteMap>>();
  const hasteMapInstances = await Promise.all(
    configs.map((config, index) => {
      const key = hasteMapKeys[index];
      let hasteMap = hasteMaps.get(key);
      if (!hasteMap) {
        createDirectory(config.cacheDirectory);
        hasteMap = Runtime.createHasteMap(config, {
          console: new CustomConsole(outputStream, outputStream),
          maxWorkers,
          resetCache: !config.cache,
          watch,
          watchman: globalConfig.watchman,
          workerThreads: globalConfig.workerThreads,
        });
        hasteMaps.set(key, hasteMap);
      }
      return hasteMap;
    }),
  );
  const contexts = await Promise.all(
    configs.map(async (config, index) =>
      createContext(config, await hasteMapInstances[index].build()),
    ),
  );
  // After the build, which records that the haste map caches are in use.
  pruneUnusedCaches(configs);
  performance.mark('jest/buildContextsAndHasteMaps:end');

  return {contexts, hasteMapInstances};
}
