/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import type {Config} from '@jest/types';
import {loadConfig, normalize} from '../';

const rootDir = path.resolve(__dirname, '__fixtures__/load-config');
const configPath = path.join(rootDir, 'jest.config.js');

const argv = {$0: '', _: [], seed: 1} as Config.Argv;

test('loads a config file and applies its preset', async () => {
  await expect(loadConfig(configPath)).resolves.toEqual({
    moduleNameMapper: {
      '^only-preset$': '<rootDir>/preset-module.js',
      '^shared$': '<rootDir>/preset-module.js',
    },
    rootDir,
    setupFiles: ['<rootDir>/preset-setup.js', '<rootDir>/setup.js'],
    testEnvironment: 'jsdom',
    testMatch: ['**/*.preset.js'],
    transform: {
      '\\.only-preset$': '<rootDir>/preset-transform.js',
      '\\.shared$': '<rootDir>/preset-transform.js',
    },
  });
});

test('resolves a relative path from the current working directory', async () => {
  const config = await loadConfig(path.relative(process.cwd(), configPath));

  expect(config.rootDir).toBe(rootDir);
});

test('finds the config of a parent directory', async () => {
  await expect(loadConfig(path.join(rootDir, 'nested'))).resolves.toEqual(
    await loadConfig(configPath),
  );
});

test('rejects when the path does not exist', async () => {
  await expect(loadConfig(path.join(rootDir, 'missing'))).rejects.toThrow(
    "Can't find a root directory while resolving a config file path.",
  );
});

test('rejects when the preset does not exist', async () => {
  await expect(
    loadConfig({preset: './missing-preset.js', rootDir}),
  ).rejects.toThrow('./missing-preset.js');
});

test('leaves a config object without a preset as written', async () => {
  const config: Config.InitialOptions = {
    projects: ['<rootDir>/a', {preset: './missing-preset.js'}],
    roots: ['<rootDir>/src', './lib'],
  };

  await expect(loadConfig(config)).resolves.toEqual({
    ...config,
    rootDir: process.cwd(),
  });
});

test('resolves a relative `rootDir` of a config object from the current working directory', async () => {
  const config = await loadConfig({
    preset: './preset.js',
    rootDir: path.relative(process.cwd(), rootDir),
  });

  expect(config.rootDir).toBe(rootDir);
  expect(config.testEnvironment).toBe('jsdom');
});

test('does not change the config object', async () => {
  const config = {
    preset: './preset.js',
    rootDir: path.relative(process.cwd(), rootDir),
    setupFiles: ['<rootDir>/setup.js'],
    transform: {'\\.user$': '<rootDir>/user-transform.js'},
  };
  const copy = structuredClone(config);

  await loadConfig(config);

  expect(config).toEqual(copy);
});

describe('merging the preset', () => {
  const config: Config.InitialOptions = {
    moduleNameMapper: {
      '^only-user$': '<rootDir>/user-module.js',
      '^shared$': '<rootDir>/user-module.js',
    },
    preset: './preset.js',
    rootDir,
    setupFiles: ['<rootDir>/setup.js'],
    testEnvironment: undefined,
    testMatch: ['**/*.user.js'],
    transform: {
      '\\.only-user$': '<rootDir>/user-transform.js',
      '\\.shared$': '<rootDir>/user-transform.js',
    },
  };

  test('joins `setupFiles`, and lets other arrays replace the ones of the preset', async () => {
    const {setupFiles, testMatch} = await loadConfig(config);

    expect(setupFiles).toEqual([
      '<rootDir>/preset-setup.js',
      '<rootDir>/setup.js',
    ]);
    expect(testMatch).toEqual(['**/*.user.js']);
  });

  test('puts the `moduleNameMapper` and `transform` entries of the user first', async () => {
    const {moduleNameMapper, transform} = await loadConfig(config);

    expect(Object.entries(moduleNameMapper!)).toEqual([
      ['^only-user$', '<rootDir>/user-module.js'],
      ['^shared$', '<rootDir>/user-module.js'],
      ['^only-preset$', '<rootDir>/preset-module.js'],
    ]);
    expect(Object.entries(transform!)).toEqual([
      ['\\.only-user$', '<rootDir>/user-transform.js'],
      ['\\.shared$', '<rootDir>/user-transform.js'],
      ['\\.only-preset$', '<rootDir>/preset-transform.js'],
    ]);
  });

  test('normalizes to the same options as the config it started from', async () => {
    const fromLoaded = await normalize(await loadConfig(config), argv);
    const fromUser = await normalize(config, argv);

    expect(fromLoaded.options).toEqual(fromUser.options);
  });
});
