/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {tmpdir} from 'node:os';
import * as path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import * as fs from 'graceful-fs';
import type {Config} from '@jest/types';
import {NormalizedConfig, RawConfig, loadConfig, readConfigs} from '../';

const fixtures = path.resolve(__dirname, '__fixtures__/load-config');
const workspace = path.join(fixtures, 'projects');

let root: string;

beforeEach(() => {
  root = fs.realpathSync.native(
    fs.mkdtempSync(path.join(tmpdir(), 'raw-config-')),
  );
});

afterEach(() => {
  jest.restoreAllMocks();
  fs.rmSync(root, {force: true, recursive: true});
});

const write = (file: string, options: Config.InitialOptions) => {
  const filePath = path.join(root, file);
  fs.mkdirSync(path.dirname(filePath), {recursive: true});
  fs.writeFileSync(filePath, `module.exports = ${JSON.stringify(options)};`);
};

const toUrl = (...segments: Array<string>) =>
  pathToFileURL(path.join(...segments)).href;

const names = (configs: ReadonlyArray<Config.ProjectConfig>) =>
  configs.map(({displayName}) => displayName?.name).sort();

test('has the options of the config file and of its preset', async () => {
  const rawConfig = await loadConfig({cwd: fixtures});

  expect(rawConfig.options).toEqual({
    rootDir: fixtures,
    setupFiles: ['<rootDir>/preset-setup.js', '<rootDir>/setup.js'],
    testMatch: ['**/*.preset.js'],
    transform: {'\\.preset$': '<rootDir>/preset-transform.js'},
  });
  expect(rawConfig.projects).toEqual([]);
});

test('has the options of every project and of its preset', async () => {
  write('jest.config.js', {
    projects: ['a', {displayName: 'inline', preset: '<rootDir>/preset.js'}],
  });
  write('preset.js', {testTimeout: 7});
  write('a/jest.config.js', {displayName: 'a', preset: '../preset.js'});

  const {projects} = await loadConfig({cwd: root});

  expect(projects.map(({options}) => options)).toEqual([
    {displayName: 'a', rootDir: path.join(root, 'a'), testTimeout: 7},
    {displayName: 'inline', rootDir: root, testTimeout: 7},
  ]);
});

test('has the URL of the config file, also for an inline project', async () => {
  const {configUrl, projects} = await loadConfig({cwd: workspace});

  expect(configUrl).toBe(toUrl(workspace, 'jest.config.js'));
  expect(
    Object.fromEntries(
      projects.map(project => [project.options.displayName, project.configUrl]),
    ),
  ).toEqual({
    'glob-a': toUrl(workspace, 'packages/glob-a/jest.config.js'),
    'glob-b': toUrl(workspace, 'packages/glob-b/jest.config.js'),
    inline: configUrl,
    path: toUrl(workspace, 'packages/path/jest.config.js'),
  });
});

test('encodes the path of the config file in the URL', async () => {
  const directory = 'a b#c%20d';
  write(`${directory}/jest.config.js`, {});

  const {configUrl} = await loadConfig({cwd: path.join(root, directory)});
  const again = await loadConfig({config: configUrl});

  expect(configUrl).toMatch(
    /^file:\/\/\/.*\/a%20b%23c%2520d\/jest\.config\.js$/,
  );
  expect(fileURLToPath(configUrl!)).toBe(
    path.join(root, directory, 'jest.config.js'),
  );
  expect(again.configUrl).toBe(configUrl);
});

test('has the path of a `package.json` without a config', async () => {
  const packagePath = path.join(root, 'package.json');
  fs.writeFileSync(packagePath, '{}');

  const rawConfig = await loadConfig({cwd: root});

  expect(rawConfig.configUrl).toBe(toUrl(packagePath));
  expect(rawConfig.options).toEqual({rootDir: root});
});

test('normalizes the options, and does not change them', async () => {
  const rawConfig = await loadConfig({cwd: fixtures});
  const loaded = structuredClone(rawConfig.options);

  const {projectConfigs} = await rawConfig.normalize();

  expect(projectConfigs[0]).toMatchObject({
    setupFiles: [
      path.join(fixtures, 'preset-setup.js'),
      path.join(fixtures, 'setup.js'),
    ],
    testMatch: ['**/*.preset.js'],
  });
  expect(rawConfig.options).toEqual(loaded);
});

test('does not change nested options', async () => {
  write('reporter.js', {});
  write('jest.config.js', {reporters: [['<rootDir>/reporter.js', {}]]});
  const rawConfig = await loadConfig({cwd: root});

  const {globalConfig} = await rawConfig.normalize();

  expect(globalConfig.reporters).toEqual([
    [path.join(root, 'reporter.js'), {}],
  ]);
  expect(rawConfig.options.reporters).toEqual([['<rootDir>/reporter.js', {}]]);
});

test.each([
  ['a single config', fixtures],
  ['several projects', workspace],
])('normalizes %s to the configs of a run', async (_, cwd) => {
  const rawConfig = await loadConfig({cwd});
  const {globalConfig, projectConfigs} = await rawConfig.normalize();

  const run = await readConfigs({$0: '', _: []}, [cwd], {cwd});

  expect(projectConfigs).toEqual(run.configs);
  expect({...globalConfig, seed: 0}).toEqual({...run.globalConfig, seed: 0});
});

test('has the projects of a preset', async () => {
  write('jest.config.js', {preset: './preset.js'});
  write('preset.js', {projects: ['<rootDir>/a']});
  write('a/jest.config.js', {displayName: 'a'});

  const rawConfig = await loadConfig({cwd: root});
  const {projectConfigs} = await rawConfig.normalize();

  expect(rawConfig.projects.map(({options}) => options.displayName)).toEqual([
    'a',
  ]);
  expect(names(projectConfigs)).toEqual(['a']);
});

test('loads no files when it is normalized', async () => {
  write('jest.config.js', {preset: './preset.js', projects: ['a']});
  write('preset.js', {testTimeout: 7});
  write('a/jest.config.js', {displayName: 'a', preset: '../preset.js'});
  const rawConfig = await loadConfig({cwd: root});
  for (const file of ['jest.config.js', 'preset.js', 'a/jest.config.js']) {
    fs.rmSync(path.join(root, file));
  }

  const {globalConfig, projectConfigs} = await rawConfig.normalize();

  expect(globalConfig.testTimeout).toBe(7);
  expect(projectConfigs[0].testTimeout).toBe(7);
});

test('changes what a preset has set', async () => {
  const rawConfig = await loadConfig({cwd: fixtures});

  rawConfig.options.setupFiles!.shift();
  delete rawConfig.options.testMatch;
  const {projectConfigs} = await rawConfig.normalize();

  expect(projectConfigs[0].setupFiles).toEqual([
    path.join(fixtures, 'setup.js'),
  ]);
  expect(projectConfigs[0].testMatch).not.toContain('**/*.preset.js');
});

describe('a changed `rootDir`', () => {
  test.each([
    ['relative to `cwd`', 'packages/path'],
    ['absolute', path.join(workspace, 'packages/path')],
  ])('is used for paths and the `id` if it is %s', async (_, rootDir) => {
    write('jest.config.js', {roots: ['<rootDir>']});
    const config = path.join(root, 'jest.config.js');
    const rawConfig = await loadConfig({config, cwd: workspace});
    const before = await rawConfig.normalize();

    rawConfig.options.rootDir = rootDir;
    const after = await rawConfig.normalize();

    const directory = path.join(workspace, 'packages/path');
    expect(after.globalConfig.rootDir).toBe(directory);
    expect(after.projectConfigs[0].roots).toEqual([directory]);
    expect(after.projectConfigs[0].id).not.toBe(before.projectConfigs[0].id);
  });

  test('does not look up the preset and the projects again', async () => {
    write('jest.config.js', {
      preset: '<rootDir>/preset.js',
      projects: ['<rootDir>/a'],
    });
    write('preset.js', {testTimeout: 1});
    write('a/jest.config.js', {displayName: 'a'});
    write('other/preset.js', {testTimeout: 2});
    write('other/a/jest.config.js', {displayName: 'other'});
    const rawConfig = await loadConfig({cwd: root});

    rawConfig.options.rootDir = 'other';
    const {globalConfig, projectConfigs} = await rawConfig.normalize();

    expect(globalConfig.rootDir).toBe(path.join(root, 'other'));
    expect(globalConfig.testTimeout).toBe(1);
    expect(names(projectConfigs)).toEqual(['a']);
  });

  test.each(['missing', ''])(
    'rejects `%s` with the error of `loadConfig`',
    async rootDir => {
      const loadError = await loadConfig({
        cwd: fixtures,
        overrides: {rootDir},
      }).catch((error: Error) => error);
      const rawConfig = await loadConfig({cwd: fixtures});
      rawConfig.options.rootDir = rootDir;

      expect(loadError).toBeInstanceOf(Error);
      await expect(rawConfig.normalize()).rejects.toThrow(
        (loadError as Error).message,
      );
    },
  );
});

test('uses changed options of the root and of a project', async () => {
  const rawConfig = await loadConfig({cwd: workspace});
  const inline = rawConfig.projects.find(
    ({options}) => options.displayName === 'inline',
  )!;

  rawConfig.options.maxConcurrency = 1;
  inline.options.rootDir = '<rootDir>/packages/path';
  inline.options.testMatch = ['**/*.changed.js'];
  const {globalConfig, projectConfigs} = await rawConfig.normalize();

  expect(globalConfig.maxConcurrency).toBe(1);
  expect(
    projectConfigs.find(({displayName}) => displayName?.name === 'inline'),
  ).toMatchObject({
    rootDir: path.join(workspace, 'packages/path'),
    testMatch: ['**/*.changed.js'],
  });
});

test('does not change an earlier result, and can normalize again', async () => {
  const rawConfig = await loadConfig({cwd: fixtures});
  rawConfig.options.globals = {nested: {value: 1}};
  const before = await rawConfig.normalize();

  (rawConfig.options.globals.nested as {value: number}).value = 2;
  rawConfig.options.maxConcurrency = 1;
  const after = await rawConfig.normalize();

  expect(before.globalConfig.maxConcurrency).toBe(5);
  expect(before.projectConfigs[0].globals).toEqual({nested: {value: 1}});
  expect(after.globalConfig.maxConcurrency).toBe(1);
  expect(after.projectConfigs[0].globals).toEqual({nested: {value: 2}});
});

test('uses the options of the time of the call', async () => {
  const rawConfig = await loadConfig({cwd: workspace});

  const result = rawConfig.normalize();
  rawConfig.projects[0].options.displayName = 'late';
  rawConfig.projects.pop();
  const {projectConfigs} = await result;

  expect(names(projectConfigs)).toEqual(['glob-a', 'glob-b', 'inline', 'path']);
});

test('uses the projects of the time of the call', async () => {
  const rawConfig = await loadConfig({cwd: workspace});
  const all = rawConfig.projects;
  rawConfig.projects = all.slice(0, 1);

  const result = rawConfig.normalize();
  rawConfig.projects = all;

  expect((await result).projectConfigs).toHaveLength(1);
});

test('copies a config that is a class instance', async () => {
  fs.writeFileSync(
    path.join(root, 'jest.config.js'),
    'module.exports = new (class { verbose = true; })();',
  );
  const first = await loadConfig({cwd: root});
  first.options.verbose = false;

  const second = await loadConfig({cwd: root});

  expect(second.options.verbose).toBe(true);
});

test('does not share objects with another load or with the defaults', async () => {
  const first = await loadConfig({cwd: fixtures});
  first.options.setupFiles!.length = 0;
  const {projectConfigs} = await first.normalize();
  projectConfigs[0].moduleFileExtensions.length = 0;

  const second = await loadConfig({cwd: fixtures});
  const normalized = await second.normalize();

  expect(second.options.setupFiles).toEqual([
    '<rootDir>/preset-setup.js',
    '<rootDir>/setup.js',
  ]);
  expect(normalized.projectConfigs[0].moduleFileExtensions).toContain('js');
});

test('removes and adds projects', async () => {
  const rawConfig = await loadConfig({cwd: workspace});
  write('jest.config.js', {displayName: 'added'});

  rawConfig.projects = rawConfig.projects.filter(
    ({options}) => options.displayName === 'inline',
  );
  rawConfig.projects.push(await loadConfig({cwd: root}));
  const {globalConfig, projectConfigs} = await rawConfig.normalize();

  expect(names(projectConfigs)).toEqual(['added', 'inline']);
  expect(globalConfig.projects).toEqual([
    expect.objectContaining({displayName: 'inline'}),
    path.join(root, 'jest.config.js'),
  ]);
});

test('normalizes the projects in the order of the list', async () => {
  const rawConfig = await loadConfig({cwd: workspace});
  const normalizedNames = async () => {
    const {projectConfigs} = await rawConfig.normalize();
    return projectConfigs.map(({displayName}) => displayName?.name);
  };
  const rawNames = () =>
    rawConfig.projects.map(({options}) => options.displayName);

  expect(await normalizedNames()).toEqual(rawNames());

  rawConfig.projects.reverse();
  expect(await normalizedNames()).toEqual(rawNames());
});

test('uses the root config if every project is removed', async () => {
  const rawConfig = await loadConfig({cwd: workspace});

  rawConfig.projects = [];
  const {globalConfig, projectConfigs} = await rawConfig.normalize();

  expect(globalConfig.projects).toEqual([]);
  expect(projectConfigs.map(config => config.rootDir)).toEqual([workspace]);
});

describe('a config that lists only itself', () => {
  const options = {
    displayName: 'root',
    maxWorkers: 2,
    projects: ['<rootDir>'],
    testTimeout: 1,
  };

  const loadFromDirectory = () => loadConfig({cwd: root});

  beforeEach(() => {
    write('jest.config.js', options);
    write('sub/file.js', {});
  });

  test.each([
    ['its directory', loadFromDirectory],
    ['a subdirectory', () => loadConfig({cwd: path.join(root, 'sub')})],
    ['an object', () => RawConfig.from(options, {cwd: root})],
  ])('is its own project, loaded from %s', async (_, load) => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    const rawConfig = await load();
    const {globalConfig, projectConfigs} = await rawConfig.normalize();

    expect(rawConfig.projects).toHaveLength(1);
    expect(rawConfig.projects[0]).not.toBe(rawConfig);
    expect(rawConfig.projects[0].configUrl).toBe(rawConfig.configUrl);
    expect(rawConfig.projects[0].options).toEqual(rawConfig.options);
    expect(globalConfig).toMatchObject({maxWorkers: 2, projects: [root]});
    expect(names(projectConfigs)).toEqual(['root']);
    expect(warn).not.toHaveBeenCalled();
  });

  test('normalizes to the configs of a run', async () => {
    const argv = {$0: '', _: []};
    const run = await readConfigs(argv, [root], {cwd: root});

    const rawConfig = await loadFromDirectory();
    const {globalConfig, projectConfigs} = await rawConfig.normalize();

    expect({...globalConfig, seed: 0}).toEqual({...run.globalConfig, seed: 0});
    expect(projectConfigs).toEqual(run.configs);
  });

  test('has options of its own as a project', async () => {
    const rawConfig = await loadFromDirectory();

    rawConfig.options.testTimeout = 2;
    rawConfig.projects[0].options.testTimeout = 3;
    const {globalConfig, projectConfigs} = await rawConfig.normalize();

    expect(globalConfig.testTimeout).toBe(2);
    expect(projectConfigs[0].testTimeout).toBe(3);
  });

  test('can be removed, and can have others next to it', async () => {
    write('a/jest.config.js', {displayName: 'a'});
    const rawConfig = await loadFromDirectory();

    rawConfig.projects.unshift(
      await loadConfig({config: 'a/jest.config.js', cwd: root}),
    );
    const both = await rawConfig.normalize();
    rawConfig.projects.pop();
    const one = await rawConfig.normalize();

    expect(
      both.projectConfigs.map(({displayName}) => displayName?.name),
    ).toEqual(['a', 'root']);
    expect(names(one.projectConfigs)).toEqual(['a']);
  });
});

test('rejects if `projects` of the config file only matches other files', async () => {
  write('jest.config.js', {projects: ['docs/*']});
  write('docs/README.md', {});
  const rawConfig = await loadConfig({cwd: root});

  await expect(rawConfig.normalize()).rejects.toThrow(
    'No configuration found for any project',
  );
});

test('rejects a project without a list of projects', async () => {
  const rawConfig = await loadConfig({cwd: workspace});
  rawConfig.projects[0].projects = undefined as never;

  await expect(rawConfig.normalize()).rejects.toThrow(
    '`projects` of a `RawConfig` must be an array',
  );
});

test.each(['options', 'projects'] as const)(
  'rejects `%s` without a value',
  async name => {
    const rawConfig = await loadConfig({cwd: fixtures});
    rawConfig[name] = undefined as never;

    await expect(rawConfig.normalize()).rejects.toThrow(
      `\`${name}\` of a \`RawConfig\` must be an`,
    );
  },
);

test.each([
  ['projects', ['packages/path'], 'Change the list in `projects`'],
  ['preset', './preset.js', 'presets are already applied'],
])('rejects `%s` in the options', async (name, value, message) => {
  const rawConfig = await loadConfig({cwd: workspace});
  expect(rawConfig.options).not.toHaveProperty(name);

  Object.assign(rawConfig.options, {[name]: value});

  await expect(rawConfig.normalize()).rejects.toThrow(
    `\`options\` of a \`RawConfig\` cannot have \`${name}\``,
  );
  await expect(rawConfig.normalize()).rejects.toThrow(message);
});

test('rejects a project that is not a `RawConfig`', async () => {
  const rawConfig = await loadConfig({cwd: fixtures});
  rawConfig.projects.push({displayName: 'plain'} as never);

  await expect(rawConfig.normalize()).rejects.toThrow(
    '`projects` of a `RawConfig` can only have other `RawConfig` objects',
  );
});

test('rejects a project with projects of its own', async () => {
  const rawConfig = await loadConfig({cwd: fixtures});
  rawConfig.projects.push(await loadConfig({cwd: workspace}));

  await expect(rawConfig.normalize()).rejects.toThrow(
    'has projects of its own, which Jest does not support',
  );
});

test('rejects the same config file twice when it is normalized', async () => {
  write('jest.config.js', {projects: ['a', './a']});
  write('a/jest.config.js', {displayName: 'a'});
  const rawConfig = await loadConfig({cwd: root});

  await expect(rawConfig.normalize()).rejects.toThrow(
    'Two projects resolved to the same config path',
  );

  rawConfig.projects.pop();
  const {projectConfigs} = await rawConfig.normalize();
  expect(names(projectConfigs)).toEqual(['a']);
});

test('reports an invalid option of the config file when it is loaded', async () => {
  write('jest.config.js', {projects: 'a'} as never);

  await expect(loadConfig({cwd: root})).rejects.toThrow('"projects"');
});

test('validates only changed options when it is normalized', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  write('jest.config.js', {unknownInFile: 1} as never);
  const rawConfig = await loadConfig({cwd: root});
  expect(warn).toHaveBeenCalledTimes(1);

  Object.assign(rawConfig.options, {unknownChange: 1});
  await rawConfig.normalize();
  await rawConfig.normalize();
  expect(warn).toHaveBeenCalledTimes(2);
  expect(warn).toHaveBeenLastCalledWith(
    expect.stringContaining('unknownChange'),
  );

  rawConfig.options.verbose = 'yes' as never;
  await expect(rawConfig.normalize()).rejects.toThrow('"verbose"');
  await expect(rawConfig.normalize()).rejects.toThrow('"verbose"');
});

test.each(['added', 'loaded'])(
  'warns about a changed global option of a project that is %s and was normalized alone',
  async kind => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const rawConfig = await loadConfig({cwd: workspace});
    if (kind === 'added') {
      rawConfig.projects = [await loadConfig({cwd: fixtures})];
    }
    const [project] = rawConfig.projects;

    project.options.maxWorkers = 2;
    await project.normalize();
    expect(warn).not.toHaveBeenCalled();

    await rawConfig.normalize();
    await rawConfig.normalize();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('maxWorkers'));
  },
);

test.each(['in its file', 'after the load'])(
  'rejects a wrong global option of a project, set %s, when it is normalized alone',
  async when => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const wrongOptions = {maxConcurrency: 'a'} as never;
    write('jest.config.js', {projects: ['a']});
    write('a/jest.config.js', when === 'in its file' ? wrongOptions : {});
    const rawConfig = await loadConfig({cwd: root});
    const [project] = rawConfig.projects;
    Object.assign(project.options, wrongOptions);

    await rawConfig.normalize();

    expect(warn).toHaveBeenCalledTimes(1);
    await expect(project.normalize()).rejects.toThrow('"maxConcurrency"');
  },
);

test('warns about a global option of an added project', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  write('jest.config.js', {maxWorkers: 2});
  const rawConfig = await loadConfig({cwd: workspace});
  rawConfig.projects.push(await loadConfig({cwd: root}));
  expect(warn).not.toHaveBeenCalled();

  await rawConfig.normalize();

  expect(warn).toHaveBeenCalledTimes(1);
  expect(warn).toHaveBeenCalledWith(
    expect.stringContaining('not supported in an individual project'),
  );
});

test('warns about a global option in a project', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  const rawConfig = await loadConfig({cwd: workspace});

  rawConfig.projects[0].options.maxWorkers = 2;
  await rawConfig.normalize();

  expect(warn).toHaveBeenCalledTimes(1);
  expect(warn).toHaveBeenCalledWith(
    expect.stringContaining('not supported in an individual project'),
  );
});

test('reads the `jest` key of a `package.json`', async () => {
  fs.writeFileSync(
    path.join(root, 'package.json'),
    JSON.stringify({jest: {displayName: 'package'}, name: 'x'}),
  );

  const rawConfig = await loadConfig({cwd: root});
  const {projectConfigs} = await rawConfig.normalize();

  expect(rawConfig.options).toEqual({displayName: 'package', rootDir: root});
  expect(projectConfigs[0].rootDir).toBe(root);
});

test('freezes the normalized configs and their list', async () => {
  const rawConfig = await loadConfig({cwd: fixtures});
  const {globalConfig, projectConfigs} = await rawConfig.normalize();

  expect(Object.isFrozen(globalConfig)).toBe(true);
  expect(Object.isFrozen(projectConfigs)).toBe(true);
  expect(Object.isFrozen(projectConfigs[0])).toBe(true);
});

describe('source', () => {
  test('has the options as they are written, without `overrides`', async () => {
    const {projects, source} = await loadConfig({
      cwd: workspace,
      overrides: {maxConcurrency: 9, preset: path.join(fixtures, 'preset.js')},
    });

    expect(source).toEqual(
      jest.requireActual('./__fixtures__/load-config/projects/jest.config.js'),
    );
    expect(projects.map(project => project.source)).toContainEqual({
      displayName: 'inline',
      rootDir: 'packages/inline',
    });
  });

  test('does not change when the same file is loaded again', async () => {
    write('jest.config.js', {projects: [{displayName: 'a'}]});
    await loadConfig({cwd: root});

    const {source} = await loadConfig({cwd: root});

    expect(source).toEqual({projects: [{displayName: 'a'}]});
  });

  test('has the result of a config function', async () => {
    fs.writeFileSync(
      path.join(root, 'jest.config.js'),
      'module.exports = async () => ({verbose: true});',
    );

    const {source} = await loadConfig({cwd: root});

    expect(source).toEqual({verbose: true});
  });

  test('is frozen at every level, and does not change with `options`', async () => {
    write('jest.config.js', {
      globals: {nested: {value: 1}},
      reporters: [['default', {}]],
    });
    const {options, source} = await loadConfig({cwd: root});

    options.globals!.nested = 2;

    expect(source.globals).toEqual({nested: {value: 1}});
    for (const value of [
      source,
      source.globals,
      source.globals!.nested,
      source.reporters,
      source.reporters![0],
    ]) {
      expect(Object.isFrozen(value)).toBe(true);
    }
  });

  test('does not freeze the objects of the config file', async () => {
    fs.writeFileSync(
      path.join(root, 'jest.config.js'),
      'class Plugin {} module.exports = {globals: {plugin: new Plugin()}};',
    );
    const config = require(path.join(root, 'jest.config.js'));

    const {source} = await loadConfig({cwd: root});

    expect(source.globals!.plugin).toBe(config.globals.plugin);
    expect(Object.isFrozen(config.globals)).toBe(false);
    expect(Object.isFrozen(config.globals.plugin)).toBe(false);
  });
});

describe('from', () => {
  const configPath = path.join(fixtures, 'jest.config.js');

  test.each([
    ['a path', async () => configPath],
    ['a URL string', async () => pathToFileURL(configPath).href],
    ['a `URL`', async () => pathToFileURL(configPath)],
    [
      'options',
      async () => jest.requireActual<Config.InitialOptions>(configPath),
    ],
    ['a `RawConfig`', async () => loadConfig({cwd: fixtures})],
  ])('makes each form of config from %s', async (_, getConfig) => {
    const config = await getConfig();

    const rawConfig = await RawConfig.from(config, {cwd: fixtures});
    const normalizedConfig = await NormalizedConfig.from(config, {
      cwd: fixtures,
    });

    expect(rawConfig.options.testMatch).toEqual(['**/*.preset.js']);
    expect(normalizedConfig.projectConfigs[0]).toMatchObject({
      rootDir: fixtures,
      testMatch: ['**/*.preset.js'],
    });
  });

  test('returns a config that already has the form', async () => {
    const rawConfig = await loadConfig({cwd: fixtures});
    const normalizedConfig = await rawConfig.normalize();

    await expect(RawConfig.from(rawConfig)).resolves.toBe(rawConfig);
    await expect(NormalizedConfig.from(normalizedConfig)).resolves.toBe(
      normalizedConfig,
    );
  });

  test('loads an object from a `cwd` that is a URL', async () => {
    const rawConfig = await RawConfig.from(
      {projects: ['packages/path']},
      {cwd: pathToFileURL(workspace)},
    );

    expect(rawConfig.options.rootDir).toBe(workspace);
    expect(rawConfig.projects[0].configUrl).toBe(
      toUrl(workspace, 'packages/path/jest.config.js'),
    );
  });

  test('loads the projects of an object, and does not change the object', async () => {
    const options = {
      projects: [
        'packages/path',
        {displayName: 'inline', rootDir: '<rootDir>'},
      ],
    };
    const written = structuredClone(options);

    const rawConfig = await RawConfig.from(options, {cwd: workspace});

    expect(rawConfig.configUrl).toBeUndefined();
    expect(rawConfig.options.rootDir).toBe(workspace);
    expect(rawConfig.projects.map(project => project.configUrl)).toEqual([
      toUrl(workspace, 'packages/path/jest.config.js'),
      undefined,
    ]);
    expect(options).toEqual(written);
    expect(rawConfig.source).toEqual(written);
  });

  test('adds an object as a project', async () => {
    const rawConfig = await loadConfig({cwd: workspace});

    rawConfig.projects = [
      await RawConfig.from({displayName: 'a'}, {cwd: workspace}),
      await RawConfig.from({displayName: 'b'}, {cwd: workspace}),
    ];
    const {projectConfigs} = await rawConfig.normalize();

    expect(names(projectConfigs)).toEqual(['a', 'b']);
  });

  test('validates an object once, when it is loaded', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    const rawConfig = await RawConfig.from({unknownOption: 1} as never, {
      cwd: root,
    });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('unknownOption'));

    await rawConfig.normalize();
    expect(warn).toHaveBeenCalledTimes(1);
  });

  test('uses the object as it is at the time of the call', async () => {
    const options = {globals: {value: 1}};

    const result = RawConfig.from(options, {cwd: root});
    options.globals.value = 2;
    const rawConfig = await result;

    expect(rawConfig.options.globals).toEqual({value: 1});
    expect(rawConfig.source.globals).toEqual({value: 1});
  });

  test.each([
    ['RawConfig', RawConfig],
    ['NormalizedConfig', NormalizedConfig],
  ])('`%s.from` rejects an option it does not have', async (_, configClass) => {
    const rawConfig = await loadConfig({cwd: fixtures});

    for (const config of [configPath, {}, rawConfig]) {
      await expect(
        configClass.from(config, {cwd: fixtures, overrides: {}} as never),
      ).rejects.toThrow('`overrides` is not an option of `from`');
    }
  });

  test('rejects anything else, also a `NormalizedConfig`', async () => {
    const rawConfig = await loadConfig({cwd: fixtures});
    const normalizedConfig = await rawConfig.normalize();

    for (const value of [
      undefined,
      null,
      5,
      [],
      () => ({}),
      normalizedConfig,
    ]) {
      await expect(RawConfig.from(value as never)).rejects.toThrow(
        'A config must be a path, a `file:` URL, an object with options or a `RawConfig`',
      );
    }
  });
});

describe('with a second copy of `jest-config`', () => {
  let other: typeof import('../');

  beforeEach(() => {
    jest.isolateModules(() => {
      other = require('../');
    });
  });

  test('recognises the configs of the other copy', async () => {
    const rawConfig = await other.loadConfig({cwd: fixtures});
    const normalizedConfig = await rawConfig.normalize();

    expect(rawConfig).not.toBeInstanceOf(RawConfig);
    expect(RawConfig.isRawConfig(rawConfig)).toBe(true);
    expect(RawConfig.isRawConfig(normalizedConfig)).toBe(false);
    expect(RawConfig.isRawConfig({})).toBe(false);
    expect(NormalizedConfig.isNormalizedConfig(normalizedConfig)).toBe(true);
    await expect(NormalizedConfig.from(rawConfig)).resolves.toMatchObject({
      projectConfigs: [{rootDir: fixtures}],
    });
  });

  test('treats a project of the other copy like one of this copy', async () => {
    write('jest.config.js', {
      projects: ['a', {displayName: 'b'}, {displayName: 'c'}],
    });
    write('a/jest.config.js', {displayName: 'a'});
    const normalizeWithProjectsOf = async (copy: {
      loadConfig: typeof loadConfig;
    }) => {
      const rawConfig = await loadConfig({cwd: root});
      rawConfig.projects = (await copy.loadConfig({cwd: root})).projects;
      return rawConfig.normalize();
    };

    const {globalConfig, projectConfigs} = await normalizeWithProjectsOf(other);

    expect(globalConfig.projects).toEqual([
      path.join(root, 'a/jest.config.js'),
      {displayName: 'b'},
      {displayName: 'c'},
    ]);
    expect(projectConfigs).toEqual(
      (await normalizeWithProjectsOf({loadConfig})).projectConfigs,
    );
    expect(projectConfigs).toEqual(
      (await readConfigs({$0: '', _: []}, [root], {cwd: root})).configs,
    );
  });

  test('rejects the same config file from both copies', async () => {
    const rawConfig = await loadConfig({cwd: workspace});
    rawConfig.projects = [
      await loadConfig({cwd: fixtures}),
      await other.loadConfig({cwd: fixtures}),
    ];

    await expect(rawConfig.normalize()).rejects.toThrow(
      'Two projects resolved to the same config path',
    );
  });

  test('uses only the public members of a project of another version', async () => {
    write('a b/sub/file.js', {});
    const rawConfig = await loadConfig({cwd: fixtures});
    const project = {
      [Symbol.for('jest.RawConfig')]: true,
      configUrl: toUrl(root, 'a b/jest.config.js'),
      options: {displayName: 'other', rootDir: '<rootDir>/sub'},
      projects: [],
      source: {displayName: 'other'},
    };

    rawConfig.projects = [project as unknown as RawConfig];
    const {projectConfigs} = await rawConfig.normalize();

    expect(projectConfigs[0]).toMatchObject({
      displayName: {name: 'other'},
      rootDir: path.join(root, 'a b/sub'),
    });
  });

  test('normalizes a project of the other copy', async () => {
    const rawConfig = await loadConfig({cwd: fixtures});
    const {projects} = await other.loadConfig({cwd: workspace});
    for (const project of projects) {
      project.options.testTimeout = 3;
    }

    rawConfig.projects = projects;
    const {projectConfigs} = await rawConfig.normalize();

    expect(names(projectConfigs)).toEqual([
      'glob-a',
      'glob-b',
      'inline',
      'path',
    ]);
    expect(projectConfigs.map(({testTimeout}) => testTimeout)).toEqual([
      3, 3, 3, 3,
    ]);
  });
});

describe('`NODE_ENV`', () => {
  const nodeEnv = process.env.NODE_ENV;
  const readsNodeEnv =
    'module.exports = {globals: {[__filename]: String(process.env.NODE_ENV)}};';
  const options = {preset: './preset.js', projects: ['<rootDir>/a']};

  const seenValues = ({options, projects}: RawConfig) =>
    [options, ...projects.map(project => project.options)].map(({globals}) =>
      Object.values(globals!),
    );

  beforeEach(() => {
    delete process.env.NODE_ENV;
    write('jest.config.js', options);
    write('a/jest.config.js', {});
    fs.writeFileSync(path.join(root, 'preset.js'), readsNodeEnv);
    fs.writeFileSync(path.join(root, 'a/jest.config.js'), readsNodeEnv);
  });

  afterEach(() => {
    if (nodeEnv === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = nodeEnv;
    }
  });

  describe.each<
    [string, (loadOptions?: {setNodeEnv?: boolean}) => Promise<RawConfig>]
  >([
    ['loadConfig', loadOptions => loadConfig({cwd: root, ...loadOptions})],
    [
      '`RawConfig.from` with a path',
      loadOptions =>
        RawConfig.from('jest.config.js', {cwd: root, ...loadOptions}),
    ],
    [
      '`RawConfig.from` with an object',
      loadOptions => RawConfig.from(options, {cwd: root, ...loadOptions}),
    ],
  ])('%s', (_, load) => {
    test('sets a missing value before it loads presets and projects', async () => {
      expect(seenValues(await load())).toEqual([['test'], ['test']]);
      expect(process.env.NODE_ENV).toBe('test');
    });

    test.each(['production', ''])('keeps `%s`', async value => {
      process.env.NODE_ENV = value;

      expect(seenValues(await load())).toEqual([[value], [value]]);
      expect(process.env.NODE_ENV).toBe(value);
    });

    test('changes nothing in `process.env` with `setNodeEnv: false`', async () => {
      const before = {...process.env};

      const rawConfig = await load({setNodeEnv: false});
      await rawConfig.normalize();

      expect(seenValues(rawConfig)).toEqual([['undefined'], ['undefined']]);
      expect({...process.env}).toEqual(before);
    });

    test('rejects another type, and then sets nothing', async () => {
      await expect(load({setNodeEnv: 0 as never})).rejects.toThrow(
        '`setNodeEnv` must be a boolean',
      );
      expect(process.env.NODE_ENV).toBeUndefined();
    });
  });

  test('is set before the root config file is loaded', async () => {
    fs.writeFileSync(path.join(root, 'jest.config.js'), readsNodeEnv);

    expect(seenValues(await loadConfig({cwd: root}))).toEqual([['test']]);
  });

  test('is set by `NormalizedConfig.from`, unless that is turned off', async () => {
    await NormalizedConfig.from({}, {cwd: root, setNodeEnv: false});
    expect(process.env.NODE_ENV).toBeUndefined();

    await NormalizedConfig.from({}, {cwd: root});
    expect(process.env.NODE_ENV).toBe('test');
  });
});
