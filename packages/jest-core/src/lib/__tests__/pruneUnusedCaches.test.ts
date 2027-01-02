/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {tmpdir} from 'node:os';
import * as path from 'node:path';
import * as fs from 'graceful-fs';
import {makeProjectConfig} from '@jest/test-utils';
import {getTransformCacheDirectory} from '@jest/transform';
import type {Config} from '@jest/types';
import HasteMap from 'jest-haste-map';
import pruneUnusedCaches from '../pruneUnusedCaches';

jest.mock('graceful-fs', () => {
  const actual =
    jest.requireActual<typeof import('graceful-fs')>('graceful-fs');
  return {
    ...actual,
    lstatSync: jest.fn(actual.lstatSync),
    renameSync: jest.fn(actual.renameSync),
    rmSync: jest.fn(actual.rmSync),
    unlinkSync: jest.fn(actual.unlinkSync),
  };
});

const actualFs = jest.requireActual<typeof fs>('graceful-fs');

const DAY = 24 * 60 * 60 * 1000;
const MARKER = 'jest-cache-last-pruned';

let root: string;
let cacheDirectory: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'jest-prune-caches-'));
  cacheDirectory = path.join(root, 'cache');
  fs.mkdirSync(cacheDirectory);
  // A paused clock keeps a slow machine from reaching the time limit.
  jest.spyOn(Date, 'now').mockReturnValue(Date.now());
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.mocked(fs.lstatSync).mockImplementation(actualFs.lstatSync);
  jest.mocked(fs.rmSync).mockImplementation(actualFs.rmSync);
  jest.mocked(fs.unlinkSync).mockImplementation(actualFs.unlinkSync);
  jest.clearAllMocks();
  fs.rmSync(root, {force: true, recursive: true});
});

const makeConfig = (overrides: Partial<Config.ProjectConfig> = {}) =>
  makeProjectConfig({cache: true, cacheDirectory, id: 'current', ...overrides});

const daysAgo = (days: number) => new Date(Date.now() - days * DAY);

const age = (entryPath: string, days: number) => {
  fs.utimesSync(entryPath, daysAgo(days), daysAgo(days));
  return entryPath;
};

const transformCachePath = (id: string, version = '1.0.0') =>
  HasteMap.getCacheFilePath(
    cacheDirectory,
    `jest-transform-cache-${id}`,
    version,
  );
const perfCachePath = (id: string) =>
  HasteMap.getCacheFilePath(cacheDirectory, `perf-cache-${id}`);
const hasteMapCachePath = (id: string) =>
  HasteMap.getCacheFilePath(
    cacheDirectory,
    `haste-map-${id}-${'a'.repeat(32)}`,
    '1.0.0',
  );

const makeDirectory = (entryPath: string, days: number) => {
  for (const child of ['0a', '0b']) {
    fs.mkdirSync(path.join(entryPath, child), {recursive: true});
    fs.writeFileSync(path.join(entryPath, child, 'file'), 'code');
  }
  return age(entryPath, days);
};

const makeFile = (entryPath: string, days: number) => {
  fs.writeFileSync(entryPath, 'data');
  return age(entryPath, days);
};

const entries = () =>
  fs
    .readdirSync(cacheDirectory)
    .filter(name => name !== MARKER)
    .sort();

const isRecent = (entryPath: string) =>
  Date.now() - fs.lstatSync(entryPath).mtimeMs < DAY;

const prune = (...configs: Array<Config.ProjectConfig>) =>
  pruneUnusedCaches(configs.length > 0 ? configs : [makeConfig()]);

const advanceClockOnEachRemoval = () => {
  let time = Date.now();
  jest.spyOn(Date, 'now').mockImplementation(() => time);
  jest.mocked(fs.rmSync).mockImplementation((...args) => {
    time += 10_000;
    actualFs.rmSync(...args);
  });
  jest.mocked(fs.unlinkSync).mockImplementation((...args) => {
    time += 10_000;
    actualFs.unlinkSync(...args);
  });
};

test('removes caches that were not used for a month', () => {
  makeDirectory(transformCachePath('old'), 31);
  makeFile(perfCachePath('old'), 31);
  makeFile(hasteMapCachePath('old'), 31);

  prune();

  expect(entries()).toEqual([]);
});

// Guards the length of the period after which caches expire.
test('keeps caches that were used in the last month', () => {
  const kept = [
    makeDirectory(transformCachePath('recent'), 29),
    makeFile(perfCachePath('recent'), 29),
    makeFile(hasteMapCachePath('recent'), 29),
  ];

  prune();

  expect(entries()).toEqual(kept.map(entry => path.basename(entry)).sort());
});

test('records the use of the caches of every project in the run', () => {
  const configs = [makeConfig({id: 'one'}), makeConfig({id: 'two'})];
  const used = configs.flatMap(config => [
    makeDirectory(getTransformCacheDirectory(config), 90),
    makeFile(perfCachePath(config.id), 90),
  ]);

  prune(...configs);

  expect(used.map(isRecent)).toEqual([true, true, true, true]);
});

test('without cache, records the use of the transform cache only', () => {
  const config = makeConfig({cache: false});
  const transformCache = makeDirectory(getTransformCacheDirectory(config), 90);
  const perfCache = makeFile(perfCachePath(config.id), 90);
  const other = makeDirectory(transformCachePath('other'), 90);

  prune(config);

  expect(isRecent(transformCache)).toBe(true);
  expect(isRecent(perfCache)).toBe(false);
  expect(fs.existsSync(other)).toBe(true);
  expect(fs.existsSync(path.join(cacheDirectory, MARKER))).toBe(false);
});

// Guards that caches managed by a custom haste map are left alone.
test('does nothing with a custom haste map', () => {
  const config = makeConfig();
  const transformCache = makeDirectory(getTransformCacheDirectory(config), 90);
  const other = makeDirectory(transformCachePath('other'), 90);

  prune(config, makeConfig({haste: {hasteMapModulePath: '/custom.js'}}));

  expect(isRecent(transformCache)).toBe(false);
  expect(fs.existsSync(other)).toBe(true);
});

// Guards the patterns, since `cacheDirectory` can hold unrelated files.
test('leaves other files and directories alone', () => {
  const hash = 'a'.repeat(32);
  const directories = [
    'notes',
    'jest-transform-cache-backup',
    `jest-transform-cache-${hash}`,
    `my-jest-transform-cache-app-${hash}`,
    `jest-transform-cache-app-${hash}.zip`,
    `jest-transform-cache-app-${hash}.expired-1.zip`,
    `my-jest-transform-cache-app-${hash}.expired-1`,
  ];
  const files = [
    'notes.txt',
    `haste-map-${hash}`,
    `haste-map-app-${hash}`,
    'haste-map-watchman-sockname-501',
    `my-perf-cache-app-${hash}`,
    `perf-cache-app-${hash}.bak`,
  ];
  for (const name of directories) {
    makeDirectory(path.join(cacheDirectory, name), 90);
  }
  for (const name of files) {
    makeFile(path.join(cacheDirectory, name), 90);
  }

  prune();

  expect(entries()).toEqual([...directories, ...files].sort());
});

// Guards that a matching name alone isn't enough to remove an entry.
test('leaves entries of an unexpected type alone', () => {
  const kept = [
    makeFile(transformCachePath('file'), 90),
    makeFile(`${transformCachePath('file')}.expired-1`, 90),
    makeDirectory(perfCachePath('directory'), 90),
    makeDirectory(hasteMapCachePath('directory'), 90),
  ];

  prune();

  expect(entries()).toEqual(kept.map(entry => path.basename(entry)).sort());
});

// Guards that symbolic links are neither removed nor followed.
test('does not follow symbolic links', () => {
  const target = makeDirectory(path.join(root, 'target'), 90);
  const config = makeConfig();
  const links = [
    getTransformCacheDirectory(config),
    transformCachePath('other'),
    `${transformCachePath('other')}.expired-1`,
    perfCachePath('other'),
  ];
  for (const link of links) {
    fs.symlinkSync(target, link, 'junction');
    fs.lutimesSync(link, daysAgo(90), daysAgo(90));
  }

  prune();

  expect(entries()).toEqual(links.map(link => path.basename(link)).sort());
  expect(isRecent(target)).toBe(false);
  expect(fs.readdirSync(target).sort()).toEqual(['0a', '0b']);
});

test('does not remove the target of a symbolic link inside a cache', () => {
  const target = makeDirectory(path.join(root, 'target'), 90);
  const cache = makeDirectory(transformCachePath('old'), 90);
  fs.symlinkSync(target, path.join(cache, '0c'), 'junction');
  age(cache, 90);

  prune();

  expect(entries()).toEqual([]);
  expect(fs.readdirSync(target).sort()).toEqual(['0a', '0b']);
});

describe('throttling', () => {
  test('prunes at most once a day', () => {
    prune();
    const marker = path.join(cacheDirectory, MARKER);
    expect(isRecent(marker)).toBe(true);
    const cache = makeDirectory(transformCachePath('old'), 90);

    age(marker, 0.5);
    prune();
    expect(fs.existsSync(cache)).toBe(true);

    age(marker, 1.5);
    prune();
    expect(fs.existsSync(cache)).toBe(false);
    expect(isRecent(marker)).toBe(true);
  });

  test('prunes each cache directory of the run', () => {
    const second = path.join(root, 'second');
    fs.mkdirSync(second);
    const cache = makeDirectory(
      path.join(second, path.basename(transformCachePath('old'))),
      90,
    );

    prune(makeConfig(), makeConfig({cacheDirectory: second}));

    expect(fs.existsSync(cache)).toBe(false);
  });

  // Guards that Jest doesn't take over something else with the marker's name.
  test('leaves a marker path that is not a file alone', () => {
    const marker = makeDirectory(path.join(cacheDirectory, MARKER), 90);
    const cache = makeDirectory(transformCachePath('old'), 90);

    prune();

    expect(fs.existsSync(cache)).toBe(true);
    expect(isRecent(marker)).toBe(false);
  });

  // Guards that a file system error doesn't fail the run.
  test('ignores a cache directory that does not exist', () => {
    expect(() =>
      prune(makeConfig({cacheDirectory: path.join(root, 'missing')})),
    ).not.toThrow();
  });
});

describe('caches of Jest versions that do not record use', () => {
  // Guards projects that an older Jest still runs in the same directory.
  test('keeps them while their project still runs', () => {
    const cache = makeDirectory(transformCachePath('legacy'), 90);
    makeFile(perfCachePath('legacy'), 1);

    prune();

    expect(fs.existsSync(cache)).toBe(true);
  });

  test('removes them when a newer cache of the project is in use', () => {
    const old = makeDirectory(transformCachePath('app', '1.0.0'), 90);
    const current = makeDirectory(transformCachePath('app', '2.0.0'), 1);
    makeFile(perfCachePath('app'), 1);

    prune();

    expect(fs.existsSync(old)).toBe(false);
    expect(fs.existsSync(current)).toBe(true);
  });

  test('removes them when only other projects run', () => {
    const cache = makeDirectory(transformCachePath('app'), 90);
    makeFile(perfCachePath('other'), 1);

    prune();

    expect(fs.existsSync(cache)).toBe(false);
  });
});

describe('time limit', () => {
  test('stops removing and continues an hour later', () => {
    makeDirectory(transformCachePath('one'), 90);
    makeDirectory(transformCachePath('two'), 90);
    advanceClockOnEachRemoval();

    prune();

    const left = entries();
    expect(left).toHaveLength(2);
    const expired = left.filter(name => name.includes('.expired-'));
    expect(expired).toHaveLength(1);
    expect(fs.readdirSync(path.join(cacheDirectory, expired[0]))).toHaveLength(
      1,
    );

    jest.spyOn(Date, 'now').mockReturnValue(Date.now());
    jest.mocked(fs.rmSync).mockImplementation(actualFs.rmSync);
    const marker = path.join(cacheDirectory, MARKER);
    const wait = (minutes: number) => {
      const time = new Date(fs.statSync(marker).mtimeMs - minutes * 60_000);
      fs.utimesSync(marker, time, time);
    };
    wait(50);
    prune();
    expect(entries()).toHaveLength(2);

    wait(20);
    prune();
    expect(entries()).toEqual([]);
  });

  test('also stops in a directory left by an earlier prune', () => {
    const expired = makeDirectory(`${transformCachePath('one')}.expired-1`, 0);
    advanceClockOnEachRemoval();

    prune();

    expect(fs.readdirSync(expired)).toHaveLength(1);
  });

  test('also stops after removing files', () => {
    makeFile(perfCachePath('one'), 90);
    makeFile(perfCachePath('two'), 90);
    advanceClockOnEachRemoval();

    prune();

    expect(entries()).toHaveLength(1);
  });
});

describe('concurrent changes and errors', () => {
  // Guards the second check of the time right before removing.
  test('keeps a cache that another run started to use during the scan', () => {
    const cache = makeDirectory(transformCachePath('app'), 90);
    let calls = 0;
    jest.mocked(fs.lstatSync).mockImplementation(((
      ...args: Parameters<typeof fs.lstatSync>
    ) => {
      if (args[0] === cache && ++calls === 2) {
        age(cache, 0);
      }
      return actualFs.lstatSync(...args);
    }) as typeof fs.lstatSync);

    prune();

    expect(calls).toBe(2);
    expect(fs.existsSync(cache)).toBe(true);
  });

  test('skips an entry that disappeared during the scan', () => {
    const gone = makeDirectory(transformCachePath('gone'), 90);
    const other = makeDirectory(transformCachePath('other'), 90);
    jest.mocked(fs.lstatSync).mockImplementation(((
      ...args: Parameters<typeof fs.lstatSync>
    ) => {
      if (args[0] === gone) {
        actualFs.rmSync(gone, {force: true, recursive: true});
      }
      return actualFs.lstatSync(...args);
    }) as typeof fs.lstatSync);

    prune();

    expect(fs.existsSync(other)).toBe(false);
  });

  test('goes on when a cache cannot be removed', () => {
    makeDirectory(transformCachePath('one'), 90);
    makeDirectory(transformCachePath('two'), 90);
    jest.mocked(fs.renameSync).mockImplementationOnce(() => {
      throw Object.assign(new Error('busy'), {code: 'EBUSY'});
    });

    prune();

    expect(entries()).toHaveLength(1);
  });

  test('moves a cache away before removing its files', () => {
    const cache = makeDirectory(transformCachePath('app'), 90);
    const seen: Array<boolean> = [];
    jest.mocked(fs.rmSync).mockImplementationOnce((...args) => {
      seen.push(fs.existsSync(cache));
      actualFs.rmSync(...args);
    });

    prune();

    expect(seen).toEqual([false]);
  });
});
