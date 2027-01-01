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

export type LoadConfigOptions = {
  /**
   * The path of a config file, a directory to search for a config from, or a
   * config object. Jest searches from `rootDir` if this is left out.
   */
  config?: string | Config.InitialOptions;
  /**
   * The directory that `config` is relative to, also the `rootDir` of a config
   * object. The default is the current working directory.
   */
  rootDir?: string;
};

const readOptions = async (
  config: string | Config.InitialOptions,
  rootDir: string,
): Promise<Config.InitialOptions> => {
  if (typeof config === 'string') {
    return readConfigFileAndSetRootDir(resolveConfigPath(config, rootDir));
  }
  if (!isPlainObject(config)) {
    throw new TypeError(
      `Jest: \`config\` must be a path or a config object, but received: ${prettyFormat(config)}`,
    );
  }
  return {...config, rootDir: path.resolve(rootDir, config.rootDir ?? '')};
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
  rootDir = process.cwd(),
  config = path.resolve(rootDir),
}: LoadConfigOptions = {}): Promise<Config.InitialOptionsWithRootDir> {
  const options = normalizeRootDir(
    omitUndefinedValues(await readOptions(config, path.resolve(rootDir))),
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
