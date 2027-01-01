/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import type {Config} from '@jest/types';
import {format as prettyFormat} from 'pretty-format';
import {normalizeRootDir, omitUndefinedValues, setupPreset} from './normalize';
import readConfigFileAndSetRootDir from './readConfigFileAndSetRootDir';
import resolveConfigPath from './resolveConfigPath';

const isPlainObject = (value: unknown): value is Record<string, unknown> => {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  // An object of another realm has a different `Object.prototype`.
  const prototype = Object.getPrototypeOf(value);
  return prototype === null || Object.getPrototypeOf(prototype) === null;
};

const copyPlainValues = <T>(value: T): T => {
  if (Array.isArray(value)) {
    return value.map(item => copyPlainValues(item)) as T;
  }
  if (isPlainObject(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, copyPlainValues(item)]),
    ) as T;
  }
  return value;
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
      `Jest: \`loadConfig\` needs a path or a config object, but received: ${prettyFormat(config)}`,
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
 * @param config The path of a config file, a directory to search for a config
 * from, or a config object. A relative path, also the `rootDir` of a config
 * object, is resolved from the current working directory, which is the default.
 * @experimental
 */
export default async function loadConfig(
  config: string | Config.InitialOptions = process.cwd(),
): Promise<Config.InitialOptionsWithRootDir> {
  const options = normalizeRootDir(
    omitUndefinedValues(await readOptions(config)),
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
