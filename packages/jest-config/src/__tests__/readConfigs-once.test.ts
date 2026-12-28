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
let cwd: jest.Spied<typeof process.cwd>;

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
  cwd = jest.spyOn(process, 'cwd').mockReturnValue(root);
});

afterEach(() => {
  cwd.mockRestore();
  fs.rmSync(root, {force: true, recursive: true});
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

test('uses `--config` only for the global options of another directory', async () => {
  const directory = path.join(root, 'project');
  const projectConfig = path.join(directory, 'jest.config.js');
  writeConfig(configPath);
  writeConfig(projectConfig);

  const {configs, globalConfig} = await read({config: configPath}, [directory]);

  expect(reads.configReads).toEqual([configPath, projectConfig]);
  expect(globalConfig.bail).toBe(1);
  expect(configs.map(config => config.rootDir)).toEqual([directory]);
});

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
  writeConfig(configPath);

  const {configs} = await read({}, [root]);
  const {configs: listed} = await read({projects: [root]}, [root]);

  expect(configs[0].id).toBe(listed[0].id);
});
