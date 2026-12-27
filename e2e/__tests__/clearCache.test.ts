/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {spawnSync} from 'child_process';
import {tmpdir} from 'os';
import * as path from 'path';
import * as fs from 'graceful-fs';
import runJest from '../runJest';

const CACHE = path.resolve(tmpdir(), 'clear-cache-directory');

describe('jest --clearCache', () => {
  test('normal run results in cache directory being written', () => {
    const {exitCode} = runJest('clear-cache', [`--cacheDirectory=${CACHE}`]);

    expect(fs.existsSync(CACHE)).toBe(true);
    expect(exitCode).toBe(0);
  });
  test('clearCache results in deleted directory and exitCode 0', () => {
    expect(fs.existsSync(CACHE)).toBe(true);

    const {exitCode, stdout, stderr} = runJest('clear-cache', [
      '--clearCache',
      `--cacheDirectory=${CACHE}`,
    ]);

    expect(fs.existsSync(CACHE)).toBe(false);
    expect(stdout).toBe(`Cleared ${CACHE}`);
    expect(stderr).toBe('');
    expect(exitCode).toBe(0);
  });
  test('clearCache leaves the directory deleted when stdout is a file', () => {
    fs.mkdirSync(CACHE, {recursive: true});
    const stdoutPath = path.resolve(tmpdir(), 'clear-cache-stdout');
    const stdoutFile = fs.openSync(stdoutPath, 'w');

    const {status} = spawnSync(
      process.execPath,
      [
        path.resolve(__dirname, '../../packages/jest-cli/bin/jest.js'),
        '--clearCache',
        `--cacheDirectory=${CACHE}`,
      ],
      {
        cwd: path.resolve(__dirname, '../clear-cache'),
        stdio: ['ignore', stdoutFile, 'pipe'],
      },
    );
    fs.closeSync(stdoutFile);

    expect(fs.existsSync(CACHE)).toBe(false);
    expect(fs.readFileSync(stdoutPath, 'utf8')).toBe(`Cleared ${CACHE}\n`);
    expect(status).toBe(0);
    fs.rmSync(stdoutPath);
  });
});
