/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as fs from 'graceful-fs';
import type {Config} from '@jest/types';
import {format as prettyFormat} from 'pretty-format';
import copyPlainValues from './copyPlainValues';
import {normalizeRootDir, omitUndefinedValues, setupPreset} from './normalize';
import readConfigFileAndSetRootDir from './readConfigFileAndSetRootDir';
import resolveConfigPath from './resolveConfigPath';

export type LoadConfigOptions =
  | {
      /** The path of a config file. */
      config?: string;
      rootDir?: undefined;
    }
  | {
      config?: undefined;
      /**
       * The directory where the search for a config file starts. The default is
       * the current working directory.
       */
      rootDir?: string;
    };

const findConfigFile = ({config, rootDir}: LoadConfigOptions): string => {
  const cwd = process.cwd();

  if (config === undefined) {
    return resolveConfigPath(rootDir ?? cwd, cwd);
  }
  if (rootDir !== undefined) {
    throw new TypeError(
      'Jest: `config` and `rootDir` cannot be used together. `rootDir` is the directory where the search for a config file starts.',
    );
  }
  if (typeof config !== 'string') {
    throw new TypeError(
      `Jest: \`config\` must be the path of a config file, but received: ${prettyFormat(config)}`,
    );
  }
  if (fs.statSync(config, {throwIfNoEntry: false})?.isDirectory()) {
    throw new TypeError(
      `Jest: \`config\` must be the path of a config file, but ${config} is a directory. Use \`rootDir\` to search for a config file from a directory.`,
    );
  }
  return resolveConfigPath(config, cwd);
};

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
