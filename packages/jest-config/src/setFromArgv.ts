/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import chalk from 'chalk';
import type {Config} from '@jest/types';
import {ValidationError} from 'jest-validate';
import {BULLET, isJSONString} from './utils';

const specialArgs = new Set(['_', '$0', 'h', 'help', 'config']);

const parseJSONObject = (key: string, text: string): unknown => {
  let reason = '';
  try {
    const value = JSON.parse(text);
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return value;
    }
  } catch (error) {
    reason = `: ${(error as Error).message}`;
  }
  throw new ValidationError(
    `${BULLET}Validation Error`,
    `  Option ${chalk.bold(`--${key}`)} must be a JSON object${reason}`,
  );
};

export default function setFromArgv(
  options: Config.InitialOptions,
  argv: Config.Argv,
  overrides: Config.InitialOptions = {},
): Config.InitialOptions {
  const argvToOptions = Object.keys(argv).reduce(
    (options: Record<string, unknown>, key) => {
      if (argv[key] === undefined || specialArgs.has(key)) {
        return options;
      }

      switch (key) {
        case 'coverage':
          options.collectCoverage = argv[key];
          break;
        case 'json':
          options.useStderr = argv[key];
          break;
        case 'watchAll':
          options.watch = false;
          options.watchAll = argv[key];
          break;
        case 'env':
          options.testEnvironment = argv[key];
          break;
        case 'config':
          break;
        case 'coverageThreshold':
        case 'globals':
        case 'haste':
        case 'moduleNameMapper':
        case 'testEnvironmentOptions':
        case 'transform':
          options[key] = parseJSONObject(key, argv[key] as string);
          break;
        default:
          options[key] = argv[key];
      }
      return options;
    },
    {},
  );

  return {
    ...options,
    ...(isJSONString(argv.config) && JSON.parse(argv.config)),
    ...overrides,
    ...argvToOptions,
  };
}
