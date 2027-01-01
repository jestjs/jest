/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import * as fs from 'graceful-fs';
import type {Config} from '@jest/types';
import {format as prettyFormat} from 'pretty-format';
import copyPlainValues, {isPlainObject} from './copyPlainValues';
import {normalizeRootDir, omitUndefinedValues, setupPreset} from './normalize';
import readConfigFileAndSetRootDir from './readConfigFileAndSetRootDir';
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

function findConfigFile({
  config,
  cwd = process.cwd(),
}: LoadConfigOptions): string {
  const directory = path.resolve(cwd);

  if (getStats(directory)?.isFile()) {
    throw new TypeError(
      `Jest: \`cwd\` must be a directory, but ${directory} is a file. Use \`config\` for the path of a config file.`,
    );
  }
  if (config === undefined) {
    return resolveConfigPath(directory, directory);
  }

  const configPath = path.resolve(directory, config);
  const configStats = getStats(configPath);

  if (!configStats) {
    throw new Error(`Jest: The config file ${configPath} does not exist.`);
  }
  if (configStats.isDirectory()) {
    throw new TypeError(
      `Jest: \`config\` must be the path of a config file, but ${configPath} is a directory. Use \`cwd\` to search for a config file from a directory.`,
    );
  }
  return configPath;
}

/**
 * Loads a Jest config and applies its preset. The result has the shape that a
 * user writes, without `preset`. It is a copy, so it can be changed.
 *
 * `rootDir` is always set, to an absolute path without symlinks. Other paths,
 * `<rootDir>` tokens and `projects` stay as written. Options are not validated,
 * and defaults are not filled in.
 *
 * @experimental
 */
export default async function loadConfig(
  options: LoadConfigOptions = {},
): Promise<Config.InitialOptionsWithRootDir> {
  checkOptions(options);

  const config = normalizeRootDir(
    omitUndefinedValues(
      await readConfigFileAndSetRootDir(findConfigFile(options)),
    ),
  );

  if (!config.preset) {
    return copyPlainValues(config);
  }

  const configWithPreset = await setupPreset(config, config.preset);
  // Jest would apply it a second time.
  delete configWithPreset.preset;
  if (!config.id) {
    // Jest ignores the `id` of a preset.
    delete configWithPreset.id;
  }

  return copyPlainValues(configWithPreset);
}
