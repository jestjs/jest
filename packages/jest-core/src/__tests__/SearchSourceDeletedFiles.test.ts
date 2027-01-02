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
import {normalize} from 'jest-config';
import Runtime from 'jest-runtime';
import SearchSource from '../SearchSource';

let rootDir: string;
let searchSource: SearchSource;

const file = (name: string) => path.join(rootDir, name);

const write = (name: string, content: string) => {
  fs.mkdirSync(path.dirname(file(name)), {recursive: true});
  fs.writeFileSync(file(name), content);
};

const find = async (...changed: Array<string>) => {
  const {tests} = await searchSource.findTestRelatedToChangedFiles(
    {
      changedFiles: new Set(changed.map(file)),
      repos: {git: new Set([rootDir]), hg: new Set(), sl: new Set()},
    },
    false,
  );
  return tests.map(test => path.basename(test.path)).sort();
};

beforeAll(async () => {
  rootDir = fs.realpathSync.native(
    fs.mkdtempSync(path.join(tmpdir(), 'jest-deleted-files-')),
  );
  write('src/module.test.js', "require('./gone');");
  write('src/asset.test.js', "require('./gone.css');");
  write('src/skipped.test.js', "require('./ignored/gone');");
  write('src/outside.test.js', "require('../src-outside/gone');");
  write('src/kept.test.js', "require('./kept');");
  write('src/kept.js', '');
  write('src/snapshot.test.js', '');
  write('src/__snapshots__/snapshot.test.js.snap', '');

  const {options} = await normalize(
    {
      cache: false,
      cacheDirectory: file('cache'),
      id: 'SearchSource-deleted-files',
      moduleFileExtensions: ['js'],
      modulePathIgnorePatterns: ['ignored'],
      rootDir,
      roots: ['<rootDir>/src'],
    },
    {} as Config.Argv,
  );
  const context = await Runtime.createContext(options, {
    maxWorkers: 1,
    watchman: false,
  });
  // Like a custom haste map that leaves out files on disk.
  const exists = context.hasteFS.exists.bind(context.hasteFS);
  jest
    .spyOn(context.hasteFS, 'exists')
    .mockImplementation(name => !name.endsWith('.snap') && exists(name));
  searchSource = new SearchSource(context);
});

afterAll(() => {
  fs.rmSync(rootDir, {force: true, recursive: true});
});

test('finds tests that import a deleted module', async () => {
  expect(await find('src/gone.js')).toEqual(['module.test.js']);
});

test('finds the test of a deleted snapshot', async () => {
  expect(await find('src/__snapshots__/kept.test.js.snap')).toEqual([
    'kept.test.js',
  ]);
});

// Guards subclasses that override `findRelatedTests`.
test('uses `findRelatedTests` if no file was deleted', async () => {
  const findRelatedTests = jest.spyOn(searchSource, 'findRelatedTests');
  try {
    expect(await find('src/kept.js')).toEqual(['kept.test.js']);
    expect(findRelatedTests).toHaveBeenCalledTimes(1);
  } finally {
    findRelatedTests.mockRestore();
  }
});

// Guards against treating these paths as deleted modules.
test.each([
  ['has another extension', 'src/gone.css'],
  ['is ignored', 'src/ignored/gone.js'],
  ['is outside the roots', 'src-outside/gone.js'],
  ['still exists', 'src/__snapshots__/snapshot.test.js.snap'],
])('ignores a missing file that %s', async (_, name) => {
  expect(await find(name)).toEqual([]);
});

// Guards the message about skipped `--findRelatedTests` paths.
test('does not treat missing `--findRelatedTests` paths as deleted', async () => {
  const {tests} = await searchSource.findRelatedTestsFromPattern(
    [file('src/gone.js')],
    false,
  );
  expect(tests).toEqual([]);
});
