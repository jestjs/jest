/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'path';
import {tmpdir} from 'os';
import * as fs from 'graceful-fs';
import runJest from '../runJest';

const messages = [
  'from global setup',
  'from reporter',
  'from test a',
  'from test b',
];

test.each([
  ['in band', ['--runInBand']],
  ['in child processes', ['--maxWorkers=2']],
  ['in worker threads', ['--maxWorkers=2', '--workerThreads']],
])('`--json` prints only JSON to stdout %s', (_, args) => {
  const {exitCode, stderr, stdout} = runJest('json-stdout', [
    '--json',
    ...args,
  ]);

  expect(exitCode).toBe(0);
  expect(JSON.parse(stdout)).toMatchObject({
    numPassedTests: 2,
    success: true,
  });
  for (const message of messages) {
    expect(stderr).toContain(message);
  }
});

test('`--json --outputFile` prints nothing to stdout', () => {
  const directory = fs.mkdtempSync(path.join(tmpdir(), 'json-stdout-'));
  try {
    const outputFile = path.join(directory, 'results.json');
    const {exitCode, stderr, stdout} = runJest('json-stdout', [
      '--json',
      `--outputFile=${outputFile}`,
    ]);

    expect(exitCode).toBe(0);
    expect(stdout).toBe('');
    expect(stderr).toContain('from test a');
    expect(JSON.parse(fs.readFileSync(outputFile, 'utf8')).success).toBe(true);
  } finally {
    fs.rmSync(directory, {force: true, recursive: true});
  }
});

test('tests still write to stdout without `--json`', () => {
  const {stdout} = runJest('json-stdout', ['--runInBand']);

  for (const message of messages) {
    expect(stdout).toContain(message);
  }
});
