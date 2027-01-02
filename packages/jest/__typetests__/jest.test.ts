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
  NormalizedConfig,
  RawConfig,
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
    expect(loadConfig()).type.toBe<Promise<RawConfig>>();
    expect(loadConfig({cwd: './project'})).type.toBe<Promise<RawConfig>>();
    expect(loadConfig({config: './jest.config.js'})).type.toBe<
      Promise<RawConfig>
    >();
    expect(
      loadConfig({config: './jest.config.js', cwd: './project'}),
    ).type.toBe<Promise<RawConfig>>();
    expect(loadConfig).type.not.toBeCallableWith('./jest.config.js');
    expect(loadConfig).type.toBeCallableWith({overrides: {testTimeout: 1}});
    expect(loadConfig).type.toBeCallableWith({setNodeEnv: false});
    expect(loadConfig).type.toBeCallableWith({
      config: new URL('file:///jest.config.js'),
      cwd: new URL('file:///'),
    });
    expect(loadConfig).type.not.toBeCallableWith({overrides: {id: 'a'}});
    expect(loadConfig).type.not.toBeCallableWith({} as Config);
    expect(loadConfig).type.not.toBeCallableWith({rootDir: './project'});
    expect(loadConfig).type.not.toBeCallableWith({
      config: {preset: 'some-preset'},
    });
  });

  test('has options that can be changed', () => {
    expect<RawConfig['options']>().type.toBe<
      Omit<Config, 'preset' | 'projects'>
    >();
    expect<RawConfig['options']>().type.not.toHaveProperty('preset');
    expect<RawConfig['options']>().type.not.toHaveProperty('projects');
    expect<RawConfig['projects']>().type.toBe<Array<RawConfig>>();
  });

  test('has a readonly `configUrl`', () => {
    expect<Pick<RawConfig, 'configUrl'>>().type.toBe<{
      readonly configUrl: string | undefined;
    }>();
  });

  test('has readonly `source`', () => {
    expect<Pick<RawConfig, 'source'>>().type.toBe<{
      readonly source: Readonly<Config>;
    }>();
  });

  test('is made from a path, options or a `RawConfig`', () => {
    expect(RawConfig.from).type.toBeCallableWith('./jest.config.js');
    expect(RawConfig.from).type.toBeCallableWith(new URL('file:///a.js'));
    expect(RawConfig.from).type.toBeCallableWith({} as Config, {cwd: '.'});
    expect(RawConfig.from).type.toBeCallableWith('.', {setNodeEnv: false});
    expect(RawConfig.from).type.toBeCallableWith({} as RawConfig);
    expect(RawConfig.from).type.not.toBeCallableWith({} as NormalizedConfig);
    expect(NormalizedConfig.from).type.toBeCallableWith({} as NormalizedConfig);
    expect(RawConfig).type.not.toBeConstructableWith();
  });

  test('normalizes to the configs of a run, which are not a config for Jest', () => {
    expect<ReturnType<RawConfig['normalize']>>().type.toBe<
      Promise<NormalizedConfig>
    >();
    expect<
      NormalizedConfig['globalConfig']
    >().type.toBe<ExportedGlobalConfig>();
    expect<NormalizedConfig['projectConfigs']>().type.toBe<
      ReadonlyArray<ExportedProjectConfig>
    >();
    expect<Config>().type.not.toBeAssignableFrom<NormalizedConfig>();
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
