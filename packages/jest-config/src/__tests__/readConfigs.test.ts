/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {tmpdir} from 'os';
import * as path from 'path';
import * as fs from 'graceful-fs';
import type {Config} from '@jest/types';
import {readConfigs} from '../';

let root: string;
let configPath: string;

const reads = globalThis as unknown as {configReads: Array<string>};

const writeConfig = (file: string, options: Config.InitialOptions = {}) => {
  fs.mkdirSync(path.dirname(file), {recursive: true});
  fs.writeFileSync(
    file,
    `module.exports = () => {
      globalThis.configReads.push(${JSON.stringify(file)});
      return {...${JSON.stringify(options)}, bail: globalThis.configReads.length};
    };`,
  );
};

const read = (argv: Partial<Config.Argv>, projects: Array<string>) =>
  readConfigs({$0: '', _: [], ...argv} as Config.Argv, projects);

beforeEach(() => {
  // The native version also expands short Windows names, as Jest does.
  root = fs.realpathSync.native(
    fs.mkdtempSync(path.join(tmpdir(), 'jest-config-once-')),
  );
  configPath = path.join(root, 'jest.config.js');
  reads.configReads = [];
  jest.spyOn(process, 'cwd').mockReturnValue(root);
});

afterEach(() => {
  jest.restoreAllMocks();
  fs.rmSync(root, {force: true, recursive: true});
});

test('readConfigs() throws when called without project paths', async () => {
  await expect(
    // @ts-expect-error
    readConfigs(null /* argv */, [] /* projectPaths */),
  ).rejects.toThrow('jest: No configuration found for any project.');
});

test('reads the config of the current directory once', async () => {
  writeConfig(configPath);

  const {configs, globalConfig} = await read({}, [root]);

  expect(reads.configReads).toEqual([configPath]);
  expect(globalConfig.bail).toBe(1);
  expect(configs.map(config => config.rootDir)).toEqual([root]);
});

test('reads the config from `--config` once', async () => {
  const otherPath = path.join(root, 'other.config.js');
  writeConfig(configPath);
  writeConfig(otherPath);

  await read({config: otherPath}, [root]);

  expect(reads.configReads).toEqual([otherPath]);
});

test('reads the config of another directory once', async () => {
  const directory = path.join(root, 'project');
  const projectConfig = path.join(directory, 'jest.config.js');
  writeConfig(projectConfig);

  const {configs} = await read({}, [directory]);

  expect(reads.configReads).toEqual([projectConfig]);
  expect(configs.map(config => config.rootDir)).toEqual([directory]);
});

test.each([
  ['an absolute path', (directory: string) => directory],
  ['a relative path', (directory: string) => path.relative(root, directory)],
  // Jest lists it without the dot.
  [
    'a dot in the path',
    (directory: string) => `${root}/./${path.basename(directory)}`,
  ],
])('reads the config of `--projects` with %s once', async (_, toPath) => {
  const directory = path.join(root, 'project');
  const projectConfig = path.join(directory, 'jest.config.js');
  writeConfig(projectConfig);
  // The CLI passes the same list twice.
  const projects = [toPath(directory)];

  const {configs, globalConfig} = await read({projects}, projects);

  expect(reads.configReads).toEqual([projectConfig]);
  expect(globalConfig.projects).toHaveLength(1);
  expect(configs.map(config => config.rootDir)).toEqual([directory]);
});

test.each([
  ['an absolute path', (file: string) => file],
  ['a relative path', (file: string) => path.relative(root, file)],
])('reads a config file from `--projects` with %s once', async (_, toPath) => {
  const projectConfig = path.join(root, 'project', 'some.config.js');
  writeConfig(projectConfig);
  const projects = [toPath(projectConfig)];

  const {configs} = await read({projects}, projects);

  expect(reads.configReads).toEqual([projectConfig]);
  expect(configs.map(config => config.rootDir)).toEqual([
    path.dirname(projectConfig),
  ]);
});

test('reads a config that lists only its own directory once', async () => {
  writeConfig(configPath, {projects: ['<rootDir>']});

  const {configs, globalConfig} = await read({}, [root]);

  expect(reads.configReads).toEqual([configPath]);
  expect(globalConfig.projects).toEqual([root]);
  expect(configs.map(config => config.rootDir)).toEqual([root]);
});

test.each([
  ['the directory', 'project'],
  ['the config file', 'project/jest.config.js'],
])(
  'reads the config once if `--config` is %s of the only project',
  async (_, config) => {
    const directory = path.join(root, 'project');
    const projectConfig = path.join(directory, 'jest.config.js');
    writeConfig(projectConfig);
    const projects = [directory];

    const {configs} = await read({config, projects}, projects);

    expect(reads.configReads).toEqual([projectConfig]);
    expect(configs.map(({rootDir}) => rootDir)).toEqual([directory]);
  },
);

test.each([
  ['JSON', () => '{"rootDir": "."}'],
  ['the same file', (file: string) => file],
])(
  'ignores a file that is not a config in `--projects` if `--config` is %s',
  async (_, getConfig) => {
    const file = path.join(root, 'project.txt');
    fs.writeFileSync(file, '{}');

    await expect(
      read({config: getConfig(file), projects: [file]}, [file]),
    ).rejects.toThrow('jest: No configuration found for any project.');
  },
);

test('does not look for the config of the project if `--config` is JSON', async () => {
  const directory = path.join(root, 'project');
  writeConfig(path.join(directory, 'jest.config.js'));
  // Two configs in one directory are an error if Jest looks for one.
  writeConfig(path.join(directory, 'jest.config.cjs'));

  const {configs} = await read({config: '{"displayName": "json"}'}, [
    directory,
  ]);

  expect(reads.configReads).toEqual([]);
  expect(configs.map(config => config.displayName?.name)).toEqual(['json']);
  expect(configs.map(config => config.rootDir)).toEqual([directory]);
});

test('reads a project that the config lists as an object', async () => {
  writeConfig(configPath, {projects: [{displayName: 'inline'}]});

  const {configs} = await read({}, [root]);

  expect(reads.configReads).toEqual([configPath]);
  expect(configs.map(config => config.displayName?.name)).toEqual(['inline']);
});

test('prints a warning about the config once', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  writeConfig(configPath, {unknownOption: true} as Config.InitialOptions);

  await read({}, [root]);

  expect(warn).toHaveBeenCalledTimes(1);
  expect(warn).toHaveBeenCalledWith(expect.stringContaining('unknownOption'));
});

test.each([
  ['a path', undefined],
  ['`--projects`', ['project']],
])(
  'uses `--config` only for the global options if %s names another directory',
  async (_, projects) => {
    const directory = path.join(root, 'project');
    const projectConfig = path.join(directory, 'jest.config.js');
    writeConfig(configPath);
    writeConfig(projectConfig);

    const {configs, globalConfig} = await read({config: configPath, projects}, [
      directory,
    ]);

    expect(reads.configReads).toEqual([configPath, projectConfig]);
    expect(globalConfig.bail).toBe(1);
    expect(configs.map(config => config.rootDir)).toEqual([directory]);
  },
);

test('reads each project of the config', async () => {
  const directory = path.join(root, 'project');
  const projectConfig = path.join(directory, 'jest.config.js');
  writeConfig(configPath, {projects: [directory]});
  writeConfig(projectConfig);

  const {configs} = await read({}, [root]);

  expect(reads.configReads).toEqual([configPath, projectConfig]);
  expect(configs.map(config => config.rootDir)).toEqual([directory]);
});

test('keeps the id of the project, which names its cache', async () => {
  const directory = path.join(root, 'project');
  writeConfig(configPath);
  writeConfig(path.join(directory, 'jest.config.js'));

  const {configs} = await read({}, [root]);
  const {configs: several} = await read({}, [root, directory]);

  expect(configs[0].id).toBe(several[0].id);
});

test('reads every project if the config lists itself first', async () => {
  const directory = path.join(root, 'project');
  writeConfig(configPath, {projects: [root, directory]});
  writeConfig(path.join(directory, 'jest.config.js'));

  const {configs} = await read({}, [root]);

  expect(configs.map(config => config.rootDir)).toEqual([root, directory]);
});

test('resolves several project paths and `--config` from `cwd`', async () => {
  const cwd = path.join(root, 'elsewhere');
  writeConfig(path.join(cwd, 'base.config.js'), {maxConcurrency: 3});
  writeConfig(path.join(cwd, 'a', 'jest.config.js'));
  writeConfig(path.join(cwd, 'b', 'jest.config.js'));

  const {configs, globalConfig} = await readConfigs(
    {$0: '', _: [], config: 'base.config.js'},
    ['a', 'b'],
    {cwd},
  );

  expect(globalConfig.maxConcurrency).toBe(3);
  expect(configs.map(config => config.rootDir)).toEqual([
    path.join(cwd, 'a'),
    path.join(cwd, 'b'),
  ]);
});

test('reads the projects of a nested list', async () => {
  for (const name of ['a', 'b', 'c']) {
    writeConfig(path.join(root, name, 'jest.config.js'));
  }
  writeConfig(configPath, {projects: [['a', 'b'], 'c']} as never);

  const {configs} = await read({}, [root]);

  expect(configs.map(config => path.basename(config.rootDir))).toEqual([
    'a',
    'b',
    'c',
  ]);
});
