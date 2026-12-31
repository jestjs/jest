/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {Config} from '@jest/types';
import {ValidationError} from 'jest-validate';

const createError = (message: string, comment?: string) =>
  new ValidationError('Validation Error', message, comment);

export default function validateShardOptions(
  options: Pick<
    Config.GlobalConfig,
    | 'collectTests'
    | 'listTests'
    | 'mergeShards'
    | 'saveShard'
    | 'shard'
    | 'watch'
    | 'watchAll'
  >,
): void {
  const {mergeShards, saveShard, shard} = options;

  if (saveShard && !['all', 'coverage', 'results'].includes(saveShard)) {
    throw createError(
      `The --saveShard option takes no value, "all", "coverage" or "results", but received "${saveShard}".`,
      'Example usage: jest --shard=1/3 --saveShard\n' +
        'Example usage: jest --shard=1/3 --saveShard=coverage',
    );
  }

  if (saveShard && !shard) {
    throw createError(
      'The --saveShard option requires --shard to be specified.',
      'Example usage: jest --shard=1/3 --saveShard',
    );
  }

  if (mergeShards && shard) {
    throw createError(
      'Both --mergeShards and --shard were specified, only one is allowed.',
      'Run every shard first, and merge them in a separate run.',
    );
  }

  if (!saveShard && !mergeShards) {
    return;
  }

  for (const key of [
    'collectTests',
    'listTests',
    'watch',
    'watchAll',
  ] as const) {
    if (options[key]) {
      throw createError(
        `Both --${mergeShards ? 'mergeShards' : 'saveShard'} and \`${key}\` were specified, but cannot be used together.`,
      );
    }
  }
}
