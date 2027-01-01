/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import * as fs from 'graceful-fs';
import {tryRealpath} from 'jest-util';
import {format as prettyFormat} from 'pretty-format';
import {RawConfig} from './RawConfig';
import {isPlainObject} from './copyPlainValues';
import {loadConfigs} from './loadConfigs';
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
};

const OPTION_NAMES = new Set(['config', 'cwd']);

function checkOptions(options: unknown): void {
  if (!isPlainObject(options)) {
    throw new TypeError(
      `Jest: \`loadConfig\` takes an object with the options \`config\` and \`cwd\`, but received: ${prettyFormat(options)}`,
    );
  }
  for (const [name, value] of Object.entries(options)) {
    if (!OPTION_NAMES.has(name)) {
      throw new TypeError(
        `Jest: \`${name}\` is not an option of \`loadConfig\`. The options are \`config\` and \`cwd\`.`,
      );
    }
    if (value !== undefined && (typeof value !== 'string' || value === '')) {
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

  // `process.cwd()` has no symlinks either.
  const cwd = tryRealpath(path.resolve(options.cwd ?? process.cwd()));
  checkDirectory(cwd);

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
    {cwd},
  );
  return RawConfig.fromLoadedConfigs(
    {...loadedConfigs, root: root!},
    configPath,
  );
}
