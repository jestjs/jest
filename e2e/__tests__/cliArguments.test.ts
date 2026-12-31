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

// The parser is an ES module, so a unit test can't load it.
const parse = (commandLines: Array<Array<string>>) =>
  JSON.parse(
    execFileSync(
      process.execPath,
      [path.join(DIR, 'parse.mjs'), JSON.stringify(commandLines)],
      {encoding: 'utf8'},
    ),
  );

test('parses valid arguments', () => {
  const cases: Array<[args: Array<string>, expected: object]> = [
    [[], {}],
    [['path/to/a.test.js', 'b'], {_: ['path/to/a.test.js', 'b']}],
    [['--runInBand'], {i: true, runInBand: true}],
    [['-i', '--no-cache'], {cache: false, i: true, runInBand: true}],
    [
      ['--run-in-band', '--test-timeout', '100'],
      {i: true, runInBand: true, testTimeout: 100},
    ],
    [['--clear-mocks', 'path'], {_: ['path'], clearMocks: true}],
    [['-w', '50%'], {maxWorkers: '50%', w: '50%'}],
    [['-ow2'], {maxWorkers: '2', o: true, onlyChanged: true, w: '2'}],
    [['-w=2', '--maxWorkers=3'], {maxWorkers: '3', w: ['2', '3']}],
    [['--maxWorkers', '-1'], {maxWorkers: '-1', w: '-1'}],
    [
      ['-t', 'a name', '--testNamePattern=other'],
      {t: ['a name', 'other'], testNamePattern: ['a name', 'other']},
    ],
    [['--testNamePattern', '123'], {t: '123', testNamePattern: '123'}],
    [
      ['--testMatch', '**/a.js', '**/b.js', '--ci'],
      {ci: true, testMatch: ['**/a.js', '**/b.js']},
    ],
    [
      ['--test-match', '**/a.js', '--', 'path'],
      {_: ['path'], testMatch: ['**/a.js']},
    ],
    [
      ['--testPathIgnorePatterns', '1', '2'],
      {testPathIgnorePatterns: ['1', '2']},
    ],
    [
      ['--coverage=false', '--coverageProvider=v8'],
      {coverage: false, coverageProvider: 'v8'},
    ],
    [['--ci', 'false', 'path'], {_: ['path'], ci: false}],
    [
      ['--config', '{"rootDir": "."}'],
      {c: '{"rootDir": "."}', config: '{"rootDir": "."}'},
    ],
    [
      ['--shard=1/2', '--', '--notAnOption'],
      {_: ['--notAnOption'], shard: '1/2'},
    ],
    [['--', 'help'], {_: ['help']}],
    [['path', '--', 'help'], {_: ['path', 'help']}],
    [
      ['1.0', '--', '1.0', '007', '1e3', '0x10', '9007199254740993'],
      {_: [1, 1, '007', 1000, 16, '9007199254740993']},
    ],
    [
      ['--reporters=default', '--reporters', 'summary'],
      {reporters: ['default', 'summary']},
    ],
    [['--bail', '3'], {_: [3], b: true, bail: true}],
    [['--bail', 'path'], {_: ['path'], b: true, bail: true}],
    [['--env=jsdom'], {env: 'jsdom', testEnvironment: 'jsdom'}],
    [['--globals.a.b', '1'], {globals: {a: {b: 1}}}],
    [['--worker-idle-memory-limit=512MB'], {workerIdleMemoryLimit: '512MB'}],
  ];

  const results = parse(cases.map(([args]) => args));

  expect(results).toEqual(
    cases.map(([, expected]) => ({$0: 'jest', _: [], ...expected})),
  );
});

test.each([
  {args: ['--help'], message: 'Usage: '},
  {args: ['-h'], message: 'Usage: '},
  {args: ['help'], message: 'Usage: '},
  {args: ['path', 'help'], message: 'Usage: '},
  {args: ['help', '--', 'path'], message: 'Usage: '},
  {args: ['--help', '--config'], message: 'Usage: '},
  {args: ['--version', '--help'], message: 'Usage: '},
  {args: ['--version'], message: '-dev'},
])('prints something for $args', ({args, message}) => {
  const {exitCode, stdout} = runJest(DIR, args);

  expect(stdout).toContain(message);
  expect(exitCode).toBe(0);
});

test.each([
  {args: ['--config'], message: 'Not enough arguments following: config'},
  {
    args: ['--coverageProvider=other'],
    message:
      'The --coverageProvider option must be one of: babel, v8. Received: other',
  },
  {
    args: ['--coverageProvider=v8', '--coverageProvider=other'],
    message:
      'The --coverageProvider option must be one of: babel, v8. Received: other',
  },
  {
    args: ['--testTimeout=abc'],
    message: 'The --testTimeout option requires a number.',
  },
  {
    args: ['--runInBand', '--maxWorkers=2'],
    message: 'Both --runInBand and --maxWorkers were specified',
  },
])('explains what is wrong with $args', ({args, message}) => {
  const {exitCode, stderr} = runJest(DIR, args);

  expect(stderr).toContain('Invalid command line arguments');
  expect(stderr).toContain(message);
  // Only the error, without the help.
  expect(stderr).not.toContain('Usage: ');
  expect(exitCode).toBe(1);
});
