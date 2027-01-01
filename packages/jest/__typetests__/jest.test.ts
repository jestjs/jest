/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {describe, expect, test} from 'tstyche';
import {
  type Config,
  type ConfigLoader,
  type GlobalConfig as ExportedGlobalConfig,
  type ProjectConfig as ExportedProjectConfig,
  type LoadedConfig,
  loadConfig,
} from 'jest';

describe('Config', () => {
  test('is a reexport of the `InitialOptions`', () => {
    type InitialOptions = import('@jest/types').Config.InitialOptions;

    expect<Config>().type.toBe<InitialOptions>();
  });
});

describe('ConfigLoader', () => {
  test('gets the path of the config and the options', () => {
    expect<Parameters<ConfigLoader>>().type.toBe<
      [configPath: string, options: Record<string, unknown>]
    >();
  });

  test('returns a config, a function that returns it, or a promise', () => {
    expect<ConfigLoader>().type.toBeAssignableFrom(() => ({verbose: true}));
    expect<ConfigLoader>().type.toBeAssignableFrom(async () => ({
      verbose: true,
    }));
    expect<ConfigLoader>().type.toBeAssignableFrom(() => () => ({
      verbose: true,
    }));
    expect<ConfigLoader>().type.toBeAssignableFrom(async () => async () => ({
      verbose: true,
    }));
    expect<ConfigLoader>().type.not.toBeAssignableFrom(() => 'config');
  });
});

describe('loadConfig', () => {
  test('takes a `config` path, a `cwd`, both or nothing', () => {
    expect(loadConfig()).type.toBe<Promise<LoadedConfig>>();
    expect(loadConfig({cwd: './project'})).type.toBe<Promise<LoadedConfig>>();
    expect(loadConfig({config: './jest.config.js'})).type.toBe<
      Promise<LoadedConfig>
    >();
    expect(
      loadConfig({config: './jest.config.js', cwd: './project'}),
    ).type.toBe<Promise<LoadedConfig>>();
    expect(loadConfig).type.not.toBeCallableWith('./jest.config.js');
    expect(loadConfig).type.not.toBeCallableWith({} as Config);
    expect(loadConfig).type.not.toBeCallableWith({rootDir: './project'});
    expect(loadConfig).type.not.toBeCallableWith({
      config: {preset: 'some-preset'},
    });
  });

  test('resolves with the configs of a run, which are not a config for Jest', () => {
    expect<LoadedConfig['globalConfig']>().type.toBe<ExportedGlobalConfig>();
    expect<LoadedConfig['projectConfigs']>().type.toBe<
      ReadonlyArray<ExportedProjectConfig>
    >();
    expect<Config>().type.not.toBeAssignableFrom<LoadedConfig>();
  });
});

describe('ExportedGlobalConfig', () => {
  test('is a reexport of the `GlobalConfig`', () => {
    type GlobalConfig = import('@jest/types').Config.GlobalConfig;

    expect<ExportedGlobalConfig>().type.toBe<GlobalConfig>();
  });
});

describe('ExportedProjectConfig', () => {
  test('is a reexport of the `ProjectConfig`', () => {
    type ProjectConfig = import('@jest/types').Config.ProjectConfig;

    expect<ExportedProjectConfig>().type.toBe<ProjectConfig>();
  });
});
