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

export default function setFromArgv(
  options: Config.InitialOptions,
  argv: Config.Argv,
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
          try {
            options[key] = JSON.parse(argv[key] as string);
          } catch (error) {
            throw new ValidationError(
              `${BULLET}Validation Error`,
              `  Option ${chalk.bold(`--${key}`)} must be valid JSON: ${(error as Error).message}`,
            );
          }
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
    ...argvToOptions,
  };
}
