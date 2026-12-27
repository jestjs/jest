/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {execFileSync} from 'node:child_process';
import * as path from 'node:path';
import runJest from '../runJest';

const DIR = path.resolve(__dirname, '../cli-arguments');

test('parses valid arguments like yargs, without loading it', () => {
  const commandLines = [
    [],
    ['path/to/a.test.js', 'b'],
    ['--runInBand'],
    ['-i', '--no-cache'],
    ['--run-in-band', '--test-timeout', '100'],
    ['-w', '50%'],
    ['--maxWorkers', '-1'],
    ['-t', 'a name', '--testNamePattern=other'],
    ['--testNamePattern', '123'],
    ['--testMatch', '**/a.js', '**/b.js', '--ci'],
    ['--test-match', '**/a.js', '--', 'path'],
    ['--testPathIgnorePatterns', '1', '2'],
    ['--coverage=false', '--coverageProvider=v8'],
    ['--config', '{"rootDir": "."}'],
    ['--config={"testMatch": ["**/*.js"]}'],
    ['--shard=1/2', '--', '--notAnOption'],
    ['1.0', '--', '1.0', '007', '1e3', '0x10', '1.5', '9007199254740993'],
    ['--reporters=default', '--reporters', 'summary'],
    ['--bail', '3'],
    ['--bail', 'path'],
    ['--restore-mocks', '-1'],
    ['--globals.a.b', '1'],
  ];

  const {didJestLoadYargs, expected, jest} = JSON.parse(
    execFileSync(
      process.execPath,
      [path.join(DIR, 'parse.mjs'), JSON.stringify(commandLines)],
      {encoding: 'utf8'},
    ),
  );

  expect(jest).toEqual(expected);
  expect(jest).toHaveLength(commandLines.length);
  expect(didJestLoadYargs).toBe(false);
});

test.each([
  {args: ['--help'], message: 'Usage: '},
  {args: ['-h'], message: 'Usage: '},
  {args: ['help'], message: 'Usage: '},
  {args: ['--version'], message: '-dev'},
  {args: ['--get-yargs-completions', '--runInB'], message: '--runInBand'},
])('prints something for $args', ({args, message}) => {
  const {exitCode, stdout} = runJest(DIR, args);

  expect(stdout).toContain(message);
  expect(exitCode).toBe(0);
});

test.each([
  {args: ['--config'], message: 'Not enough arguments following: config'},
  {
    args: ['--coverageProvider=other'],
    message: 'Argument: coverageProvider, Given: "other"',
  },
  {
    args: ['--coverageProvider=v8', '--coverageProvider=other'],
    message: 'Argument: coverageProvider, Given: "other"',
  },
  {
    args: ['--runInBand', '--maxWorkers=2'],
    message: 'Both --runInBand and --maxWorkers were specified',
  },
])('explains what is wrong with $args', ({args, message}) => {
  const {exitCode, stderr} = runJest(DIR, args);

  expect(stderr).toContain(message);
  expect(exitCode).toBe(1);
});
