/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
import * as path from 'node:path';
import type {Config} from '@jest/types';
import {readInitialOptions} from '../';

describe(readInitialOptions, () => {
  test('should be able to use serialized jest config', async () => {
    const inputConfig = {jestConfig: 'serialized'};
    const {config, configPath} = await readInitialOptions(
      JSON.stringify(inputConfig),
    );
    expect(config).toEqual({...inputConfig, rootDir: process.cwd()});
    expect(configPath).toBeNull();
  });

  test('should allow deserialized options', async () => {
    const inputConfig = {jestConfig: 'deserialized'};
    const {config, configPath} = await readInitialOptions(undefined, {
      packageRootOrConfig: inputConfig as Config.InitialOptions,
      parentConfigDirname: process.cwd(),
    });
    expect(config).toEqual({...inputConfig, rootDir: process.cwd()});
    expect(configPath).toBeNull();
  });
  test('resolves the `rootDir` of the same options from each parent', async () => {
    const withoutRootDir: Config.InitialOptions = {};
    const withRootDir: Config.InitialOptions = {rootDir: '<rootDir>/project'};
    const one = path.resolve('/one');
    const two = path.resolve('/two');

    const rootDirs = [];
    for (const parentConfigDirname of [one, two]) {
      for (const packageRootOrConfig of [withoutRootDir, withRootDir]) {
        const {config} = await readInitialOptions(undefined, {
          packageRootOrConfig,
          parentConfigDirname,
        });
        rootDirs.push(config.rootDir);
      }
    }

    expect(rootDirs).toEqual([
      one,
      path.join(one, 'project'),
      two,
      path.join(two, 'project'),
    ]);
    expect(withoutRootDir).toEqual({});
    expect(withRootDir).toEqual({rootDir: '<rootDir>/project'});
  });
  // Note: actual file reading is tested in e2e test
});
