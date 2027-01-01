/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {tmpdir} from 'os';
import * as path from 'path';
import * as fs from 'graceful-fs';
import {cleanup, writeFiles} from '../Utils';
import runJest from '../runJest';

const DIR = path.resolve(tmpdir(), 'prune-unused-caches-test');
const CACHE = path.join(DIR, 'cache');
const MARKER = path.join(CACHE, 'jest-cache-last-pruned');
const UNUSED = `jest-transform-cache-${'a'.repeat(32)}-${'b'.repeat(32)}`;

const run = (project: string, ...args: Array<string>) =>
  runJest(path.join(DIR, project), [
    `--cacheDirectory=${CACHE}`,
    '--no-watchman',
    ...args,
  ]);

const cacheEntries = () =>
  fs
    .readdirSync(CACHE)
    .filter(name =>
      /^(?:jest-transform-cache|haste-map|perf-cache)-/.test(name),
    )
    .sort();

const makeEverythingOld = () => {
  const lastYear = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000);
  for (const name of fs.readdirSync(CACHE)) {
    fs.utimesSync(path.join(CACHE, name), lastYear, lastYear);
  }
};

beforeEach(() => {
  cleanup(DIR);
  for (const project of ['one', 'two']) {
    writeFiles(path.join(DIR, project), {
      'a.test.js': "test('passes', () => {});",
      'package.json': '{}',
    });
  }
});

afterAll(() => cleanup(DIR));

test('removes the caches of unused projects and keeps those in use', () => {
  expect(run('one').exitCode).toBe(0);
  const cachesOfOne = cacheEntries();
  expect(cachesOfOne).toHaveLength(3);
  fs.writeFileSync(path.join(CACHE, 'unrelated.txt'), '');

  makeEverythingOld();
  expect(run('one').exitCode).toBe(0);
  expect(cacheEntries()).toEqual(cachesOfOne);

  makeEverythingOld();
  expect(run('two').exitCode).toBe(0);
  const cachesOfTwo = cacheEntries();
  expect(cachesOfTwo).toHaveLength(3);
  for (const name of cachesOfOne) {
    expect(cachesOfTwo).not.toContain(name);
  }
  expect(fs.existsSync(path.join(CACHE, 'unrelated.txt'))).toBe(true);
});

test('does not remove caches with --no-cache', () => {
  writeFiles(CACHE, {[`${UNUSED}/0a/file`]: 'code'});
  makeEverythingOld();

  expect(run('one', '--no-cache').exitCode).toBe(0);
  expect(cacheEntries()).toContain(UNUSED);
  expect(fs.existsSync(MARKER)).toBe(false);

  expect(run('one').exitCode).toBe(0);
  expect(cacheEntries()).not.toContain(UNUSED);
});
