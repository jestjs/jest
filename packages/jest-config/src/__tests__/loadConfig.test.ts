/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import type {Config} from '@jest/types';
import {loadConfig, normalize, readInitialOptions} from '../';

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

test('searches for a config from `cwd` and its parent directories', async () => {
  const nested = path.relative(process.cwd(), path.join(rootDir, 'nested'));

  await expect(loadConfig({cwd: nested})).resolves.toEqual(
    await loadConfig({config: configPath}),
  );
});

test('resolves a relative `config` from `cwd`', async () => {
  const {testMatch} = await loadConfig({
    config: '../user.config.js',
    cwd: path.join(rootDir, 'nested'),
  });

  expect(testMatch).toEqual(['**/*.user.js']);
});

test('rejects a directory as `config`', async () => {
  await expect(loadConfig({config: rootDir})).rejects.toThrow(
    `\`config\` must be the path of a config file, but ${rootDir} is a directory`,
  );
});

test('rejects a file as `cwd`', async () => {
  await expect(loadConfig({cwd: configPath})).rejects.toThrow(
    `\`cwd\` must be a directory, but ${configPath} is a file`,
  );
});

test.each([
  ['a path', configPath],
  ['null', null],
  ['an array', [configPath]],
  ['a function', () => ({config: configPath})],
])('rejects %s as the argument', async (_, options) => {
  await expect(loadConfig(options as never)).rejects.toThrow(
    '`loadConfig` takes an object with the options `config` and `cwd`',
  );
});

test('rejects an unknown option', async () => {
  await expect(loadConfig({rootDir} as never)).rejects.toThrow(
    '`rootDir` is not an option of `loadConfig`',
  );
});

test.each([
  ['config', {verbose: true}],
  ['config', null],
  ['config', ''],
  ['cwd', null],
  ['cwd', ''],
])('rejects `%s` with the value %j', async (name, value) => {
  await expect(loadConfig({[name]: value} as never)).rejects.toThrow(
    `\`${name}\` must be a path, but received: `,
  );
});

test('leaves out options that are `undefined`', async () => {
  const config = await loadConfig({config: configPath, cwd: undefined});

  expect(config.rootDir).toBe(rootDir);
});

test('names the config file when it does not exist', async () => {
  await expect(
    loadConfig({config: 'missing.js', cwd: rootDir}),
  ).rejects.toThrow(
    `The config file ${path.join(rootDir, 'missing.js')} does not exist.`,
  );
});

test('names the directory when `cwd` does not exist', async () => {
  const missing = path.join(rootDir, 'missing');

  await expect(loadConfig({cwd: missing})).rejects.toThrow(
    `Provided path to resolve: ${missing}`,
  );
});

test('rejects when the preset does not exist', async () => {
  await expect(
    loadConfig({config: path.join(rootDir, 'missing-preset.config.js')}),
  ).rejects.toThrow('./missing-preset.js');
});

test('leaves a config without a preset as written', async () => {
  await expect(
    loadConfig({config: path.join(rootDir, 'no-preset.config.js')}),
  ).resolves.toEqual({
    globals: {nested: {value: 1}},
    projects: ['<rootDir>/a', {preset: './missing-preset.js'}],
    rootDir,
    roots: ['<rootDir>/src', './lib'],
  });
});

test('returns a copy of a config without a preset', async () => {
  const config = path.join(rootDir, 'no-preset.config.js');

  const loaded = await loadConfig({config});
  loaded.projects!.push('<rootDir>/b');
  (loaded.globals!.nested as {value: number}).value = 2;

  const {globals, projects} = await loadConfig({config});
  expect(globals).toEqual({nested: {value: 1}});
  expect(projects).toHaveLength(2);
});

test('returns a copy of a config with a preset', async () => {
  const loaded = await loadConfig({config: configPath});
  (loaded.testMatch as Array<string>).push('**/*.added.js');

  const {testMatch} = await loadConfig({config: configPath});
  expect(testMatch).toEqual(['**/*.preset.js']);
});

describe('merging the preset', () => {
  const config = path.join(rootDir, 'user.config.js');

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

  test('normalizes to the same options as the config file', async () => {
    const userConfig = await readInitialOptions(config);
    const fromLoaded = await normalize(await loadConfig({config}), argv);
    const fromUser = await normalize(userConfig.config, argv);

    expect(fromLoaded.options).toEqual(fromUser.options);
  });
});
