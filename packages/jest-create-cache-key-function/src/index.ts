/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 */

import {createHash} from 'node:crypto';
// eslint-disable-next-line no-restricted-imports
import {readFileSync} from 'node:fs';
import {relative} from 'node:path';
import type {TransformTypes} from '@jest/types';

// Narrower than `Transformer['getCacheKey']`, which gets the full
// `TransformOptions`, and so stays assignable to it.
type GetCacheKeyFunction = (
  sourceText: string,
  sourcePath: string,
  options: TransformTypes.CacheKeyOptions,
) => string;

const {NODE_ENV, BABEL_ENV} = process.env;

function getGlobalCacheKey(
  files: Array<string>,
  values: Array<string>,
  length: number,
) {
  return [
    NODE_ENV,
    BABEL_ENV,
    ...values,
    ...files.map((file: string) => readFileSync(file)),
  ]
    .reduce(
      (hash, chunk) => hash.update('\0', 'utf8').update(chunk || ''),
      createHash('sha1'),
    )
    .digest('hex')
    .slice(0, length);
}

function callerSupport({
  supportsDynamicImport,
  supportsExportNamespaceFrom,
  supportsStaticESM,
  supportsTopLevelAwait,
}: TransformTypes.CallerTransformOptions): string {
  return JSON.stringify({
    supportsDynamicImport,
    supportsExportNamespaceFrom,
    supportsStaticESM,
    supportsTopLevelAwait,
  });
}

function getCacheKeyFunction(
  globalCacheKey: string,
  length: number,
): GetCacheKeyFunction {
  return (sourceText, sourcePath, options) => {
    const {config, configString, instrument} = options;

    return createHash('sha1')
      .update(globalCacheKey)
      .update('\0', 'utf8')
      .update(sourceText)
      .update('\0', 'utf8')
      .update(config.rootDir ? relative(config.rootDir, sourcePath) : '')
      .update('\0', 'utf8')
      .update(instrument ? 'instrument' : '')
      .update('\0', 'utf8')
      .update(configString)
      .update('\0', 'utf8')
      .update(callerSupport(options))
      .digest('hex')
      .slice(0, length);
  };
}

/**
 * Returns a function that can be used to generate cache keys based on source code of provided files and provided values.
 *
 * @param files - Array of absolute paths to files whose code should be accounted for when generating cache key
 * @param values - Array of string values that should be accounted for when generating cache key
 * @param length - Length of the resulting key. The default is `32`, or `16` on Windows.
 * @returns A function that can be used to generate cache keys.
 */
export default function createCacheKey(
  files: Array<string> = [],
  values: Array<string> = [],
  length = process.platform === 'win32' ? 16 : 32,
): GetCacheKeyFunction {
  return getCacheKeyFunction(getGlobalCacheKey(files, values, length), length);
}
