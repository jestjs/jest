/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {tmpdir} from 'os';
import * as path from 'path';
import {glob} from 'glob';
import * as fs from 'graceful-fs';
import {readConfigs, readInitialOptions} from '../';

const names = ['a', 'b', 'c'];
let root: string;
let globSync: jest.SpiedFunction<typeof glob.sync>;

beforeEach(() => {
  // The native version also expands short Windows names, as Jest does.
  root = fs.realpathSync.native(
    fs.mkdtempSync(path.join(tmpdir(), 'jest-projects-')),
  );
  for (const name of names) {
    fs.mkdirSync(path.join(root, name));
    fs.writeFileSync(
      path.join(root, name, 'package.json'),
      JSON.stringify({jest: {displayName: name, testEnvironment: 'node'}}),
    );
  }
  globSync = jest.spyOn(glob, 'sync');
});

afterEach(() => {
  globSync.mockRestore();
  fs.rmSync(root, {force: true, recursive: true});
});

test('accepts a single glob or an array of globs in project testMatch', async () => {
  const projects = [
    {testMatch: '**/*.unit.js'},
    {testMatch: ['**/*.integration.js', '!**/fixtures/**']},
  ];
  fs.writeFileSync(
    path.join(root, 'jest.config.json'),
    JSON.stringify({projects}),
  );

  const {configs} = await readConfigs({$0: '', _: []}, [root]);

  expect(configs.map(config => config.testMatch)).toEqual([
    ['**/*.unit.js'],
    ['**/*.integration.js', '!**/fixtures/**'],
  ]);
});

test('does not change the inline projects of a config file that Node.js caches', async () => {
  const configPath = path.join(root, 'jest.config.js');
  fs.writeFileSync(
    configPath,
    "module.exports = {projects: [{displayName: 'a'}, {rootDir: '<rootDir>/b'}]};",
  );

  const {configs} = await readConfigs({$0: '', _: []}, [root]);

  expect(configs.map(config => config.rootDir)).toEqual([
    root,
    path.join(root, 'b'),
  ]);
  const {config} = await readInitialOptions(configPath);
  expect(config.projects).toEqual([
    {displayName: 'a'},
    {rootDir: '<rootDir>/b'},
  ]);
});

test('expands each project from the command line once', async () => {
  const projects = names.map(name => path.join(root, name));
  const {configs, globalConfig} = await readConfigs(
    {$0: '', _: [], projects},
    projects,
  );

  expect(configs.map(config => config.rootDir)).toEqual(projects);
  expect(globalConfig.projects).toEqual(projects);
  expect(globSync).toHaveBeenCalledTimes(projects.length);
});

test('expands each project once when `--config` is passed too', async () => {
  const configPath = path.join(root, 'jest.config.json');
  fs.writeFileSync(configPath, JSON.stringify({bail: 3}));
  const projects = names.map(name => path.join(root, name));

  const {configs, globalConfig} = await readConfigs(
    {$0: '', _: [], config: configPath, projects},
    projects,
  );

  expect(globalConfig.bail).toBe(3);
  expect(globalConfig.projects).toEqual(projects);
  expect(configs.map(config => config.rootDir)).toEqual(projects);
  expect(globSync).toHaveBeenCalledTimes(projects.length);
});

describe('projects that are linked directories', () => {
  beforeEach(() => {
    // A junction needs no extra rights on Windows.
    fs.symlinkSync(path.join(root, 'a'), path.join(root, 'link'), 'junction');
  });

  test('reads the config of a single one', async () => {
    const projects = [path.join(root, 'link')];

    const {configs} = await readConfigs({$0: '', _: [], projects}, projects);

    expect(configs).toMatchObject([
      {displayName: {name: 'a'}, rootDir: path.join(root, 'a')},
    ]);
  });

  test('reads the config of one that is listed next to other projects', async () => {
    fs.writeFileSync(
      path.join(root, 'jest.config.json'),
      JSON.stringify({projects: ['<rootDir>/link', '<rootDir>/b']}),
    );

    const {configs} = await readConfigs({$0: '', _: []}, [root]);

    expect(configs.map(config => config.displayName?.name)).toEqual(['a', 'b']);
  });

  test('reads the config twice when a glob matches the link and its target', async () => {
    fs.writeFileSync(
      path.join(root, 'jest.config.json'),
      JSON.stringify({projects: ['<rootDir>/{a,link}']}),
    );

    const {configs} = await readConfigs({$0: '', _: []}, [root]);

    expect(configs.map(config => config.rootDir)).toEqual([
      path.join(root, 'a'),
      path.join(root, 'a'),
    ]);
    expect(configs[0].id).not.toBe(configs[1].id);
  });
});
