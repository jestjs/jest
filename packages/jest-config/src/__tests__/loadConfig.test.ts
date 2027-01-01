/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as os from 'node:os';
import * as path from 'node:path';
import * as fs from 'graceful-fs';
import {loadConfig} from '../';

const rootDir = path.resolve(__dirname, '__fixtures__/load-config');
const configPath = path.join(rootDir, 'jest.config.js');

test('resolves with the normalized configs of a config file', async () => {
  const {globalConfig, projectConfigs} = await loadConfig({config: configPath});

  expect(globalConfig).toMatchObject({maxConcurrency: 5, rootDir});
  expect(projectConfigs).toHaveLength(1);
  expect(projectConfigs[0]).toMatchObject({
    rootDir,
    setupFiles: [
      path.join(rootDir, 'preset-setup.js'),
      path.join(rootDir, 'setup.js'),
    ],
    testMatch: ['**/*.preset.js'],
  });
  expect(projectConfigs[0].transform).toContainEqual([
    '\\.preset$',
    path.join(rootDir, 'preset-transform.js'),
    {},
  ]);
});

test('resolves a relative `config` from the current working directory', async () => {
  const {globalConfig} = await loadConfig({
    config: path.relative(process.cwd(), configPath),
    cwd: undefined,
  });

  expect(globalConfig.rootDir).toBe(rootDir);
});

test('resolves a relative `config` from `cwd`', async () => {
  const {globalConfig} = await loadConfig({
    config: '../jest.config.js',
    cwd: path.join(rootDir, 'nested'),
  });

  expect(globalConfig.rootDir).toBe(rootDir);
});

test('searches for a config from `cwd` and its parent directories', async () => {
  const nested = path.join(rootDir, 'nested');

  const {globalConfig, projectConfigs} = await loadConfig({
    cwd: path.relative(process.cwd(), nested),
  });

  expect(globalConfig.rootDir).toBe(rootDir);
  expect(projectConfigs[0].cwd).toBe(nested);
});

test('resolves the paths and globs of `projects` from `cwd`', async () => {
  const cwd = path.join(rootDir, 'projects');

  const {projectConfigs} = await loadConfig({cwd});

  expect(
    projectConfigs
      .map(({displayName, rootDir}) => [displayName?.name, rootDir])
      .sort(),
  ).toEqual([
    ['glob-a', path.join(cwd, 'packages/glob-a')],
    ['glob-b', path.join(cwd, 'packages/glob-b')],
    ['inline', path.join(cwd, 'packages/inline')],
    ['path', path.join(cwd, 'packages/path')],
  ]);
  expect(new Set(projectConfigs.map(config => config.cwd))).toEqual(
    new Set([cwd]),
  );
});

test('freezes the configs and the list of projects', async () => {
  const {globalConfig, projectConfigs} = await loadConfig({config: configPath});

  expect(Object.isFrozen(globalConfig)).toBe(true);
  expect(Object.isFrozen(projectConfigs)).toBe(true);
  expect(Object.isFrozen(projectConfigs[0])).toBe(true);
});

test('loads the config of a directory behind a symlink', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'load-config-'));
  const link = path.join(directory, 'link');
  fs.symlinkSync(rootDir, link, 'junction');

  try {
    const {globalConfig} = await loadConfig({cwd: link});

    expect(globalConfig.rootDir).toBe(rootDir);
  } finally {
    fs.rmSync(directory, {force: true, recursive: true});
  }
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

test('names the config file when it does not exist', async () => {
  await expect(
    loadConfig({config: 'missing.js', cwd: rootDir}),
  ).rejects.toThrow(
    `The config file ${path.join(rootDir, 'missing.js')} does not exist.`,
  );
});

test('names the directory when `cwd` does not exist', async () => {
  const missing = path.join(rootDir, 'missing');
  const message = `The directory ${missing} does not exist.`;

  await expect(loadConfig({cwd: missing})).rejects.toThrow(message);
  await expect(loadConfig({config: configPath, cwd: missing})).rejects.toThrow(
    message,
  );
});
