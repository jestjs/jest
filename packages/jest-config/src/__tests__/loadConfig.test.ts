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
  await expect(loadConfig({config: configPath})).resolves.toEqual({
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
  const config = await loadConfig({
    config: path.relative(process.cwd(), configPath),
  });

  expect(config.rootDir).toBe(rootDir);
});

test('finds the config of a parent directory', async () => {
  await expect(
    loadConfig({config: path.join(rootDir, 'nested')}),
  ).resolves.toEqual(await loadConfig({config: configPath}));
});

test('searches for a config from `rootDir` without `config`', async () => {
  const nested = path.relative(process.cwd(), path.join(rootDir, 'nested'));

  await expect(loadConfig({rootDir: nested})).resolves.toEqual(
    await loadConfig({config: configPath}),
  );
});

test.each([
  ['the path of a config file', 'jest.config.js'],
  ['a directory', 'nested'],
  ['a config object', {preset: './preset.js', rootDir: '../load-config'}],
])('resolves %s from `rootDir`', async (_, config) => {
  const loaded = await loadConfig({config, rootDir});

  expect(loaded.rootDir).toBe(rootDir);
  expect(loaded.testEnvironment).toBe('jsdom');
});

test('uses `rootDir` for a config object without its own', async () => {
  const loaded = await loadConfig({config: {preset: './preset.js'}, rootDir});

  expect(loaded.rootDir).toBe(rootDir);
  expect(loaded.testEnvironment).toBe('jsdom');
});

test('rejects when the path does not exist', async () => {
  await expect(
    loadConfig({config: path.join(rootDir, 'missing')}),
  ).rejects.toThrow(
    "Can't find a root directory while resolving a config file path.",
  );
});

test('names the directory when `rootDir` does not exist', async () => {
  const missing = path.join(rootDir, 'missing');

  await expect(loadConfig({rootDir: missing})).rejects.toThrow(
    `Provided path to resolve: ${missing}`,
  );
});

test('rejects when the preset does not exist', async () => {
  await expect(
    loadConfig({config: {preset: './missing-preset.js', rootDir}}),
  ).rejects.toThrow('./missing-preset.js');
});

test('leaves a config object without a preset as written', async () => {
  const config: Config.InitialOptions = {
    projects: ['<rootDir>/a', {preset: './missing-preset.js'}],
    roots: ['<rootDir>/src', './lib'],
  };

  await expect(loadConfig({config})).resolves.toEqual({
    ...config,
    rootDir: process.cwd(),
  });
});

test('resolves a relative `rootDir` of a config object from the current working directory', async () => {
  const config = await loadConfig({
    config: {
      preset: './preset.js',
      rootDir: path.relative(process.cwd(), rootDir),
    },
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

  await loadConfig({config});

  expect(config).toEqual(copy);
});

test('returns a copy that can be changed', async () => {
  const config = {
    globals: {nested: {value: 1}},
    projects: ['<rootDir>/a'],
    rootDir,
  };
  const copy = structuredClone(config);

  const loaded = await loadConfig({config});
  loaded.projects!.push('<rootDir>/b');
  (loaded.globals!.nested as {value: number}).value = 2;

  expect(config).toEqual(copy);
});

test('copies an option that refers to itself', async () => {
  const options: Record<string, unknown> = {name: 'reporter'};
  options.self = options;

  const config = await loadConfig({
    config: {reporters: [['<rootDir>/reporter.js', options]], rootDir},
  });

  const copy = config.reporters![0][1] as Record<string, unknown>;
  expect(copy).not.toBe(options);
  expect(copy.name).toBe('reporter');
  expect(copy.self).toBe(copy);
});

test('keeps functions and class instances in the options of a reporter', async () => {
  const onDone = () => {};
  const startTime = new Date();

  const config = await loadConfig({
    config: {
      reporters: [['<rootDir>/reporter.js', {onDone, startTime}]],
      rootDir,
    },
  });

  const options = config.reporters![0][1] as Record<string, unknown>;
  expect(options.onDone).toBe(onDone);
  expect(options.startTime).toBe(startTime);
});

test.each([
  ['a function', () => ({verbose: true})],
  ['a promise', Promise.resolve({verbose: true})],
  ['a URL', new URL('file:///jest.config.js')],
  ['null', null],
])('rejects %s', async (_, config) => {
  await expect(
    loadConfig({config: config as Config.InitialOptions}),
  ).rejects.toThrow('`config` must be a path or a config object');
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
    const {setupFiles, testMatch} = await loadConfig({config});

    expect(setupFiles).toEqual([
      '<rootDir>/preset-setup.js',
      '<rootDir>/setup.js',
    ]);
    expect(testMatch).toEqual(['**/*.user.js']);
  });

  test('puts the `moduleNameMapper` and `transform` entries of the user first', async () => {
    const {moduleNameMapper, transform} = await loadConfig({config});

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

  test('normalizes to the same options as the config object it started from', async () => {
    const fromLoaded = await normalize(await loadConfig({config}), argv);
    const fromUser = await normalize(config, argv);

    expect(fromLoaded.options).toEqual(fromUser.options);
  });
});
