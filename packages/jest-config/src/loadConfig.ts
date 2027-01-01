/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import type {Config} from '@jest/types';
import {format as prettyFormat} from 'pretty-format';
import copyPlainValues, {isPlainObject} from './copyPlainValues';
import {normalizeRootDir, omitUndefinedValues, setupPreset} from './normalize';
import readConfigFileAndSetRootDir from './readConfigFileAndSetRootDir';
import resolveConfigPath from './resolveConfigPath';

export type LoadConfigOptions =
  | {
      /**
       * The path of a config file, or a config object. The `rootDir` of a config
       * object defaults to the current working directory.
       */
      config?: string | Config.InitialOptions;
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

const readOptions = async (
  config: string | Config.InitialOptions,
): Promise<Config.InitialOptions> => {
  if (typeof config === 'string') {
    return readConfigFileAndSetRootDir(
      resolveConfigPath(config, process.cwd()),
    );
  }
  if (!isPlainObject(config)) {
    throw new TypeError(
      `Jest: \`config\` must be a path or a config object, but received: ${prettyFormat(config)}`,
    );
  }
  return {...config, rootDir: path.resolve(config.rootDir ?? '')};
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
export default async function loadConfig({
  config,
  rootDir,
}: LoadConfigOptions = {}): Promise<Config.InitialOptionsWithRootDir> {
  if (config !== undefined && rootDir !== undefined) {
    throw new TypeError(
      'Jest: `config` and `rootDir` cannot be used together. `rootDir` is the directory where the search for a config file starts.',
    );
  }

  const options = normalizeRootDir(
    omitUndefinedValues(
      await readOptions(
        config === undefined ? (rootDir ?? process.cwd()) : config,
      ),
    ),
  );

  if (!options.preset) {
    return copyPlainValues(options);
  }

  const optionsWithPreset = await setupPreset(options, options.preset);
  // Jest would apply it a second time.
  delete optionsWithPreset.preset;
  if (!options.id) {
    // Jest ignores the `id` of a preset.
    delete optionsWithPreset.id;
  }

  return copyPlainValues(optionsWithPreset);
}
