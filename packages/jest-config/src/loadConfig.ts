/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import * as fs from 'graceful-fs';
import type {Config} from '@jest/types';
import {tryRealpath} from 'jest-util';
import {format as prettyFormat} from 'pretty-format';
import {NormalizedConfig, RawConfig} from './RawConfig';
import copyPlainValues, {isPlainObject} from './copyPlainValues';
import {loadConfigs} from './loadConfigs';
import {validateOptions} from './normalize';
import resolveConfigPath from './resolveConfigPath';

export type LoadConfigOptions = {
  /**
   * The path of a config file, relative to `cwd`. Without it, Jest searches for
   * a config file from `cwd`.
   */
  config?: string;
  /**
   * The directory to load the config from, as if Jest was started there. The
   * default is the current working directory.
   */
  cwd?: string;
  /**
   * Options that replace the same ones in the config file and in every project,
   * before presets are applied, as command line options do.
   */
  overrides?: Omit<Config.InitialOptions, 'id'>;
};

const OPTION_NAMES = new Set(['config', 'cwd', 'overrides']);

function checkOverrides(overrides: unknown): void {
  if (!isPlainObject(overrides)) {
    throw new TypeError(
      `Jest: \`overrides\` must be an object with options of a config, but received: ${prettyFormat(overrides)}`,
    );
  }
  // The `id` names the cache of a project.
  if (overrides.id !== undefined) {
    throw new TypeError(
      'Jest: `overrides` cannot have `id`, because every project needs its own.',
    );
  }
  validateOptions(overrides);
}

function checkOptions(options: unknown): void {
  if (!isPlainObject(options)) {
    throw new TypeError(
      `Jest: \`loadConfig\` takes an object with the options \`config\`, \`cwd\` and \`overrides\`, but received: ${prettyFormat(options)}`,
    );
  }
  for (const [name, value] of Object.entries(options)) {
    if (!OPTION_NAMES.has(name)) {
      throw new TypeError(
        `Jest: \`${name}\` is not an option of \`loadConfig\`. The options are \`config\`, \`cwd\` and \`overrides\`.`,
      );
    }
    if (value === undefined) {
      continue;
    }
    if (name === 'overrides') {
      checkOverrides(value);
    } else if (typeof value !== 'string' || value === '') {
      throw new TypeError(
        `Jest: \`${name}\` must be a path, but received: ${prettyFormat(value)}`,
      );
    }
  }
}

const getStats = (filePath: string) =>
  fs.statSync(filePath, {throwIfNoEntry: false});

function checkDirectory(directory: string): void {
  const stats = getStats(directory);

  if (!stats) {
    throw new Error(`Jest: The directory ${directory} does not exist.`);
  }
  if (stats.isFile()) {
    throw new TypeError(
      `Jest: \`cwd\` must be a directory, but ${directory} is a file. Use \`config\` for the path of a config file.`,
    );
  }
}

function checkConfigFile(configPath: string): void {
  const stats = getStats(configPath);

  if (!stats) {
    throw new Error(`Jest: The config file ${configPath} does not exist.`);
  }
  if (stats.isDirectory()) {
    throw new TypeError(
      `Jest: \`config\` must be the path of a config file, but ${configPath} is a directory. Use \`cwd\` to search for a config file from a directory.`,
    );
  }
}

function resolveDirectory(cwd = process.cwd()): string {
  // `process.cwd()` has no symlinks either.
  const directory = tryRealpath(path.resolve(cwd));
  checkDirectory(directory);
  return directory;
}

/**
 * Loads the options of a config file and of its `projects`, and applies their
 * presets. `normalize` of the result resolves with the configs that Jest would
 * run with.
 *
 * @experimental
 */
export default async function loadConfig(
  options: LoadConfigOptions = {},
): Promise<RawConfig> {
  checkOptions(options);

  const cwd = resolveDirectory(options.cwd);
  let configPath: string;
  if (options.config === undefined) {
    configPath = resolveConfigPath(cwd, cwd);
  } else {
    configPath = path.resolve(cwd, options.config);
    checkConfigFile(configPath);
  }

  const {root, ...loadedConfigs} = await loadConfigs(
    {$0: '', _: [], config: configPath},
    [cwd],
    // The ones from the caller can change during the load.
    {cwd, overrides: copyPlainValues(options.overrides)},
  );
  return RawConfig.fromLoadedConfigs(
    {...loadedConfigs, root: root!},
    configPath,
  );
}

/**
 * Loads an object as if it was the config of `cwd`.
 */
export async function loadPlainConfig(
  config: Config.InitialOptions,
  givenCwd?: string,
): Promise<RawConfig> {
  if (
    typeof config !== 'object' ||
    config === null ||
    Array.isArray(config) ||
    NormalizedConfig.isNormalizedConfig(config)
  ) {
    throw new TypeError(
      `Jest: A config must be a path, an object with options or a \`RawConfig\`, but received: ${prettyFormat(config)}`,
    );
  }

  const cwd = resolveDirectory(givenCwd);
  const {root, ...loadedConfigs} = await loadConfigs({$0: '', _: []}, [cwd], {
    cwd,
    rootOptions: copyPlainValues({...config}),
  });
  return RawConfig.fromLoadedConfigs({...loadedConfigs, root: root!});
}
