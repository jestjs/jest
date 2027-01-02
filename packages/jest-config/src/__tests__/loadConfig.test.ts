/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as os from 'node:os';
import * as path from 'node:path';
import {pathToFileURL} from 'node:url';
import {runInNewContext} from 'node:vm';
import * as fs from 'graceful-fs';
import {type LoadConfigOptions, loadConfig} from '../';

const rootDir = path.resolve(__dirname, '__fixtures__/load-config');
const configPath = path.join(rootDir, 'jest.config.js');

const normalizedRootDir = async (options: LoadConfigOptions) => {
  const rawConfig = await loadConfig(options);
  const {globalConfig} = await rawConfig.normalize();
  return globalConfig.rootDir;
};

test('resolves a relative `config` from the current working directory', async () => {
  await expect(
    normalizedRootDir({
      config: path.relative(process.cwd(), configPath),
      cwd: undefined,
    }),
  ).resolves.toBe(rootDir);
});

test('resolves a relative `config` from `cwd`', async () => {
  await expect(
    normalizedRootDir({
      config: '../jest.config.js',
      cwd: path.join(rootDir, 'nested'),
    }),
  ).resolves.toBe(rootDir);
});

test('searches for a config from `cwd` and its parent directories', async () => {
  const nested = path.join(rootDir, 'nested');

  const rawConfig = await loadConfig({
    cwd: path.relative(process.cwd(), nested),
  });
  const {globalConfig, projectConfigs} = await rawConfig.normalize();

  expect(globalConfig.rootDir).toBe(rootDir);
  expect(projectConfigs[0].cwd).toBe(nested);
});

test('loads the config of a directory behind a symlink', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'load-config-'));
  const link = path.join(directory, 'link');
  fs.symlinkSync(rootDir, link, 'junction');

  try {
    await expect(normalizedRootDir({cwd: link})).resolves.toBe(rootDir);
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
    '`loadConfig` takes an object with the options `config`, `cwd`, `overrides` and `setNodeEnv`',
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
    `\`${name}\` must be a path or a \`file:\` URL, but received: `,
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

describe('overrides', () => {
  const workspace = path.join(rootDir, 'projects');

  test('replace the options of the root config and of every project', async () => {
    const {options, projects} = await loadConfig({
      cwd: workspace,
      overrides: {displayName: undefined, maxConcurrency: 9, testTimeout: 2},
    });

    expect(options).toMatchObject({maxConcurrency: 9, testTimeout: 2});
    expect(projects.map(project => project.options.testTimeout)).toEqual([
      2, 2, 2, 2,
    ]);
    expect(projects[0].options.displayName).toBe('path');
  });

  test('are applied before the preset', async () => {
    const {options} = await loadConfig({
      cwd: rootDir,
      overrides: {setupFiles: ['<rootDir>/other.js'], testMatch: ['**/*.js']},
    });

    expect(options).toMatchObject({
      setupFiles: ['<rootDir>/preset-setup.js', '<rootDir>/other.js'],
      testMatch: ['**/*.js'],
    });
  });

  test('can set the preset and the projects', async () => {
    const {options, projects} = await loadConfig({
      cwd: rootDir,
      overrides: {
        preset: path.join(rootDir, 'projects/packages/path/jest.config.js'),
        projects: ['projects/packages/glob-a'],
      },
    });

    expect(options.displayName).toBe('path');
    expect(projects.map(project => project.options.displayName)).toEqual([
      'glob-a',
    ]);
  });

  test.each([
    [['a'], 'must be an object'],
    [{id: 'a'}, 'cannot have `id`'],
    [{testTimeout: 'a'}, '"testTimeout"'],
  ])('reject %j', async (overrides, message) => {
    await expect(loadConfig({overrides} as never)).rejects.toThrow(message);
  });
});

describe('with a URL', () => {
  const configUrl = pathToFileURL(configPath);
  const directoryUrl = pathToFileURL(`${rootDir}${path.sep}`);
  const urlOfAnotherRealm: URL = runInNewContext(
    `new (class URL {
      get href() { return href; }
      get protocol() { return 'file:'; }
    })()`,
    {href: configUrl.href},
  );

  test.each([
    ['`config` as a string', {config: configUrl.href}],
    ['`config` as an object', {config: configUrl}],
    ['`config` as an object of another realm', {config: urlOfAnotherRealm}],
    ['`config` with a query', {config: `${configUrl.href}?update=1#a`}],
    [
      '`config` with an uppercase scheme',
      {
        config: configUrl.href.replace('file:', 'FILE:'),
      },
    ],
    ['`cwd` as a string', {cwd: directoryUrl.href}],
    ['`cwd` as an object', {cwd: directoryUrl}],
  ])('loads the config from %s', async (_, options) => {
    const rawConfig = await loadConfig(options);

    expect(rawConfig.configUrl).toBe(configUrl.href);
    expect(rawConfig.options.rootDir).toBe(rootDir);
  });

  test.each([
    'https://example.com/jest.config.js',
    new URL('https://example.com/jest.config.js'),
    'data:text/javascript,1',
    new URL('data:text/javascript,1'),
  ])('rejects another scheme: %s', async url => {
    for (const name of ['config', 'cwd']) {
      await expect(loadConfig({[name]: url})).rejects.toThrow(
        `\`${name}\` must be a path or a \`file:\` URL, but received: "${String(url)}"`,
      );
    }
  });

  test.each(['file:///a%2Fb.js', 'file:///%zz', 'file://%'])(
    'rejects the invalid URL %s',
    async config => {
      await expect(loadConfig({config})).rejects.toThrow(
        `\`config\` is not a valid \`file:\` URL: ${config}`,
      );
    },
  );

  test('uses a path that only looks like a URL if it starts with `./`', async () => {
    await expect(
      loadConfig({config: './file:x', cwd: rootDir}),
    ).rejects.toThrow(
      `The config file ${path.join(rootDir, 'file:x')} does not exist.`,
    );
  });
});
