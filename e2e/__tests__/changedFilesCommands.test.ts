/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {tmpdir} from 'node:os';
import * as path from 'node:path';
import * as fs from 'graceful-fs';
import {cleanup, writeFiles} from '../Utils';
import {findRepos} from '../changedFiles';

const DIR = path.resolve(tmpdir(), 'jest-changed-files-commands-test');
const BIN = path.join(DIR, 'bin');
const LOG = path.join(DIR, 'log.txt');
const PATH = [BIN, process.env.PATH].join(path.delimiter);

const testExceptOnWindows = process.platform === 'win32' ? test.skip : test;

// Adds a script to the path that runs in place of `sl`.
const writeSl = (script: string) => {
  writeFiles(BIN, {
    sl: `#!/usr/bin/env node\n${script}`,
    'sl.cmd': '@node "%~dp0sl" %*',
  });
  fs.chmodSync(path.join(BIN, 'sl'), 0o755);
};

beforeEach(() => cleanup(DIR));
afterEach(() => cleanup(DIR));

test('runs a script, also if it is a `.cmd` file on Windows', () => {
  writeSl('console.log("/repo", ...process.argv.slice(2))');

  expect([...findRepos([DIR], {PATH}).sl]).toEqual(['/repo root']);
});

test('finds no repository if the command fails', () => {
  writeSl('console.log("/repo"); process.exitCode = 255');

  expect(findRepos([DIR], {PATH}).sl.size).toBe(0);
});

testExceptOnWindows('stops the steam locomotive', () => {
  writeSl(`
    process.on('SIGTERM', () => {});
    require('fs').appendFileSync(${JSON.stringify(LOG)}, 'started\\n');
    process.stdout.write('\\u001B[1m');
    setInterval(() => {}, 1000);
  `);

  expect(findRepos([DIR], {PATH}).sl.size).toBe(0);
  expect(fs.readFileSync(LOG, 'utf8')).toBe('started\n');
});
