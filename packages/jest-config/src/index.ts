/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import deepMerge from 'deepmerge';
import type {Config} from '@jest/types';
import * as constants from './constants';
import {loadConfigs, loadSingleConfig} from './loadConfigs';
import {
  type ReadConfig,
  normalizeConfigs,
  normalizeSingleConfig,
} from './normalizeConfigs';

export {isJSONString} from './utils';
export {default as loadConfig} from './loadConfig';
export type {LoadConfigOptions} from './loadConfig';
export type {NormalizedConfig, RawConfig} from './RawConfig';
export {default as normalize} from './normalize';
export {default as deprecationEntries} from './Deprecated';
export {replaceRootDirInPath} from './utils';
export {default as defaults} from './Defaults';
export {default as descriptions} from './Descriptions';
export {constants};
export {readInitialOptions} from './loadConfigs';
export type {ReadJestConfigOptions} from './loadConfigs';
export type {ConfigLoader} from './readConfigFileAndSetRootDir';

type JestTestConfigObject = Config.InitialOptions;

type UserConfigFnObject = () => JestTestConfigObject;
type UserConfigFnPromise = () => Promise<JestTestConfigObject>;
type UserConfigFn = () => JestTestConfigObject | Promise<JestTestConfigObject>;
type UserConfigExport =
  | JestTestConfigObject
  | Promise<JestTestConfigObject>
  | UserConfigFnObject
  | UserConfigFnPromise
  | UserConfigFn;

/**
 * Type helper to make it easier to use Jest config accepts a direct JestTestConfigObject object, or a function that returns it. The function receives a JestTestConfigObject object.
 */
export function defineConfig(
  config: JestTestConfigObject,
): JestTestConfigObject;
export function defineConfig(
  config: Promise<JestTestConfigObject>,
): Promise<JestTestConfigObject>;
export function defineConfig(config: UserConfigFnObject): UserConfigFnObject;
export function defineConfig(config: UserConfigFnPromise): UserConfigFnPromise;
export function defineConfig(config: UserConfigFn): UserConfigFn;
export function defineConfig(config: UserConfigExport): UserConfigExport {
  return config;
}

/**
 * Merges two configuration objects, where the second object takes precedence over the first one.
 */
export function mergeConfig<
  D extends UserConfigExport,
  O extends UserConfigExport,
>(
  defaults: D extends Function ? never : D,
  overrides: O extends Function ? never : O,
): JestTestConfigObject {
  if (typeof defaults === 'function' || typeof overrides === 'function') {
    throw new TypeError('Cannot merge config in form of callback');
  }

  return deepMerge.all([defaults, overrides]);
}

export async function readConfig(
  argv: Config.Argv,
  packageRootOrConfig: string | Config.InitialOptions,
  // Whether it needs to look into `--config` arg passed to CLI.
  // It only used to read initial config. If the initial config contains
  // `project` property, we don't want to read `--config` value and rather
  // read individual configs for every project.
  skipArgvConfigOption?: boolean,
  parentConfigDirname?: string | null,
  projectIndex = Infinity,
  skipMultipleConfigError = false,
  // Whether this config is read only as a project. `readConfigs` decides it,
  // as it is the only place that knows which config supplies the global config.
  isProjectOptions = false,
  // Without it, `process.cwd()` is read each time, as a config can change it.
  cwd?: string,
): Promise<ReadConfig> {
  const loadedConfig = await loadSingleConfig(argv, packageRootOrConfig, {
    cwd,
    isProjectOptions,
    parentConfigDirname,
    readFromCwd: skipArgvConfigOption,
    skipMultipleConfigError,
  });

  return normalizeSingleConfig(loadedConfig, argv, projectIndex);
}

/**
 * Loads every config first, and then normalizes them.
 */
export async function readConfigs(
  argv: Config.Argv,
  projectPaths: Array<string>,
  options: {
    /**
     * The directory that relative paths are relative to, as if Jest was started
     * there (default is `process.cwd()`)
     */
    cwd?: string;
  } = {},
): Promise<{
  globalConfig: Config.GlobalConfig;
  configs: Array<Config.ProjectConfig>;
  hasDeprecationWarnings: boolean;
}> {
  return normalizeConfigs(await loadConfigs(argv, projectPaths, options), argv);
}
