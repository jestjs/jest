/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import type {Config} from '@jest/types';
import {normalizeRootDir, omitUndefinedValues, setupPreset} from './normalize';
import readConfigFileAndSetRootDir from './readConfigFileAndSetRootDir';
import resolveConfigPath from './resolveConfigPath';

/**
 * Loads a Jest config and applies its preset. The result has the shape that a
 * user writes, without `preset`, so it can be changed and passed on to Jest.
 *
 * `rootDir` is always set, to an absolute path. Other paths, `<rootDir>` tokens
 * and `projects` stay as written. Options are not validated, and defaults are
 * not filled in.
 *
 * @param config The path of a config file, a directory to search for a config
 * from, or a config object. A relative path, also the `rootDir` of a config
 * object, is resolved from the current working directory, which is the default.
 * @experimental
 */
export default async function loadConfig(
  config: string | Config.InitialOptions = process.cwd(),
): Promise<Config.InitialOptions> {
  const initialOptions =
    typeof config === 'string'
      ? await readConfigFileAndSetRootDir(
          resolveConfigPath(config, process.cwd()),
        )
      : {...config, rootDir: path.resolve(config.rootDir ?? '')};
  const options = normalizeRootDir(omitUndefinedValues(initialOptions));

  if (!options.preset) {
    return options;
  }

  const optionsWithPreset = await setupPreset(options, options.preset);
  // Jest would apply it a second time.
  delete optionsWithPreset.preset;
  if (!options.id) {
    // Jest ignores the `id` of a preset.
    delete optionsWithPreset.id;
  }

  return optionsWithPreset;
}
