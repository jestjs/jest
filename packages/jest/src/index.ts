/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {Config as ConfigTypes} from '@jest/types';

export {
  SearchSource,
  createTestScheduler,
  getVersion,
  isPrintedError,
  runCLI,
} from '@jest/core';

export {run, buildArgv} from 'jest-cli';

export {
  NormalizedConfig,
  RawConfig,
  defineConfig,
  loadConfig,
  mergeConfig,
} from 'jest-config';
export type {ConfigLoader, LoadConfigOptions} from 'jest-config';

export type Config = ConfigTypes.InitialOptions;
export type GlobalConfig = ConfigTypes.GlobalConfig;
export type ProjectConfig = ConfigTypes.ProjectConfig;
