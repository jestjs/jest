/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {options} from '../args';
import parseArgv from '../parseArgv';

const parse = (...args: Array<string>) => {
  const {$0, ...argv} = parseArgv(args);
  expect($0).toBe('jest');
  // The names of the options are enough for the other tests.
  for (const {alias} of Object.values(options)) {
    if (alias) {
      delete argv[alias];
    }
  }
  return argv;
};

test.each([
  {args: [], expected: {}},
  {args: ['path/to/a.test.js', 'b'], expected: {_: ['path/to/a.test.js', 'b']}},
  {args: ['1.0', '007', '-'], expected: {_: ['1.0', '007', '-']}},
])('parses the patterns in $args', ({args, expected}) => {
  expect(parse(...args)).toEqual({_: [], ...expected});
});

test.each([
  {args: ['--runInBand'], expected: {runInBand: true}},
  {args: ['--run-in-band'], expected: {runInBand: true}},
  {args: ['-i', '--no-cache'], expected: {cache: false, runInBand: true}},
  {args: ['--no-clear-mocks'], expected: {clearMocks: false}},
  {args: ['--no-stack-trace'], expected: {noStackTrace: true}},
  {args: ['--ci=false'], expected: {ci: false}},
  {args: ['--ci', 'false'], expected: {ci: false}},
  {args: ['--ci', 'true'], expected: {ci: true}},
  {args: ['--ci', '--', 'false'], expected: {_: ['false'], ci: true}},
  {args: ['--ci', 'a', 'false'], expected: {_: ['a', 'false'], ci: true}},
  {args: ['--ci=true', 'false'], expected: {_: ['false'], ci: true}},
  {args: ['--bail', '3'], expected: {_: ['3'], bail: true}},
  {args: ['-b=false', '-i=true'], expected: {bail: false, runInBand: true}},
])('parses the booleans in $args', ({args, expected}) => {
  expect(parse(...args)).toEqual({_: [], ...expected});
});

test.each([
  {args: ['-t', 'a name'], expected: {testNamePattern: 'a name'}},
  {args: ['-t=a=b'], expected: {testNamePattern: 'a=b'}},
  {args: ['--testNamePattern', '123'], expected: {testNamePattern: '123'}},
  {args: ['--testNamePattern='], expected: {testNamePattern: ''}},
  {args: ['--testNamePattern=-a'], expected: {testNamePattern: '-a'}},
  {args: ['-t', 'a', '-t', 'b'], expected: {testNamePattern: 'b'}},
  {
    args: ['--collectCoverageFrom', 'a', 'b'],
    expected: {_: ['b'], collectCoverageFrom: 'a'},
  },
  {
    args: [
      '--collectCoverageFrom',
      'a',
      '--collect-coverage-from=b',
      '--collectCoverageFrom=c',
    ],
    expected: {collectCoverageFrom: ['a', 'b', 'c']},
  },
  {args: ['--env', 'jsdom'], expected: {testEnvironment: 'jsdom'}},
  {args: ['-w2'], expected: {maxWorkers: '2'}},
  {args: ['-w', '50%'], expected: {maxWorkers: '50%'}},
  {args: ['-w', '-1'], expected: {maxWorkers: '-1'}},
  {args: ['-ow=2'], expected: {maxWorkers: '2', onlyChanged: true}},
  {args: ['--coverageProvider=v8'], expected: {coverageProvider: 'v8'}},
  {args: ['--no-config'], expected: {config: false}},
  {args: ['--test-timeout', '100'], expected: {testTimeout: 100}},
  {args: ['--seed=-5'], expected: {seed: -5}},
])('parses the values in $args', ({args, expected}) => {
  expect(parse(...args)).toEqual({_: [], ...expected});
});

test.each([
  {args: ['--testMatch', 'a', 'b', '--ci'], expected: {ci: true}},
  {args: ['--test-match=a', 'b'], expected: {}},
  {args: ['--testMatch', 'a', '--testMatch', 'b'], expected: {}},
  {args: ['--testMatch', 'a', 'b', '--', 'c'], expected: {_: ['c']}},
])('parses the list in $args', ({args, expected}) => {
  expect(parse(...args)).toEqual({_: [], testMatch: ['a', 'b'], ...expected});
});

test('adds the aliases of the options', () => {
  expect(
    parseArgv(['--testEnvironment=jsdom', '-w=2', '--no-bail']),
  ).toStrictEqual({
    $0: 'jest',
    _: [],
    b: false,
    bail: false,
    env: 'jsdom',
    maxWorkers: '2',
    testEnvironment: 'jsdom',
    w: '2',
  });
});

test('does not parse anything after --', () => {
  expect(parse('--', '-w=2', '--ci', '--')).toEqual({
    _: ['-w=2', '--ci', '--'],
  });
});

test('keeps unknown options', () => {
  expect(parse('--unknown', '--other=1', '-x=2', '--no-ci=1')).toMatchObject({
    'no-ci': '1',
    other: '1',
    unknown: true,
    x: true,
  });
});

test.each([
  {args: ['--help', '--coverageProvider=x'], expected: {help: true}},
  {args: ['-h'], expected: {help: true}},
  {args: ['--version', '-i', '-w=2'], expected: {version: true}},
])('does not check the options in $args', ({args, expected}) => {
  expect(parse(...args)).toMatchObject(expected);
});

test.each([
  {args: ['--config'], message: 'The --config option requires a value.'},
  {args: ['-c', '--ci'], message: 'The --config option requires a value.'},
  {args: ['--testMatch'], message: 'The --testMatch option requires a value.'},
  {
    args: ['--coverageProvider=x'],
    message:
      'The --coverageProvider option must be one of: babel, v8. Received: x',
  },
  {
    args: ['--coverageProvider='],
    message:
      'The --coverageProvider option must be one of: babel, v8. Received: ',
  },
  {
    args: ['--coverageThreshold.global.lines=90'],
    message:
      '--coverageThreshold.global.lines is not supported, because it has a dot. Pass an object to --coverageThreshold as JSON instead.',
  },
  {
    args: ['--testTimeout=abc'],
    message: 'The --testTimeout option requires a number.',
  },
  {
    args: ['--findRelatedTests'],
    message:
      'The --findRelatedTests option requires file paths to be specified.',
  },
])('throws for $args', ({args, message}) => {
  expect(() => parse(...args)).toThrow(message);
});
