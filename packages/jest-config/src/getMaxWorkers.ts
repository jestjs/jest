/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {availableParallelism} from 'node:os';
import chalk from 'chalk';
import type {Config} from '@jest/types';
import {ValidationError} from 'jest-validate';
import {BULLET, DOCUMENTATION_NOTE} from './utils';

export default function getMaxWorkers(
  argv: Partial<Pick<Config.Argv, 'maxWorkers' | 'runInBand'>>,
  defaultOptions?: Partial<
    Pick<Config.Argv, 'maxWorkers' | 'watch' | 'watchAll'>
  >,
): number {
  if (argv.runInBand) {
    return 1;
  }
  if (argv.maxWorkers || argv.maxWorkers === '') {
    return parseWorkers(argv.maxWorkers);
  }
  if (defaultOptions?.maxWorkers || defaultOptions?.maxWorkers === '') {
    return parseWorkers(defaultOptions.maxWorkers);
  }

  // In watch mode, Jest should be unobtrusive and not use all available CPUs.
  const numCpus = availableParallelism();
  const isWatchModeEnabled = defaultOptions?.watch || defaultOptions?.watchAll;
  return Math.max(
    isWatchModeEnabled ? Math.floor(numCpus / 2) : numCpus - 1,
    1,
  );
}

const parseWorkers = (maxWorkers: string | number): number => {
  const value = String(maxWorkers).trim();

  if (/^\d+$/.test(value) && Number.isSafeInteger(Number(value))) {
    return Math.max(Number(value), 1);
  }

  const percentage = /^(\d+(?:\.\d+)?) ?%$/.exec(value);
  if (percentage && Number(percentage[1]) <= 100) {
    const workers = (Number(percentage[1]) / 100) * availableParallelism();
    return Math.max(Math.floor(workers), 1);
  }

  throw new ValidationError(
    `${BULLET}Validation Error`,
    `  Option ${chalk.bold('maxWorkers')} must be a whole number or a percentage up to 100%, but got ${chalk.bold(String(maxWorkers))}.`,
    DOCUMENTATION_NOTE,
  );
};
