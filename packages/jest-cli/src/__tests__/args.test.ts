/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 */

import type {Config} from '@jest/types';
import {constants} from 'jest-config';
import {check, checkBooleanValues, useLastValues} from '../args';

const argv = (input: Partial<Config.Argv>): Config.Argv => input as Config.Argv;

describe('check', () => {
  it('returns true if the arguments are valid', () => {
    expect(check(argv({}))).toBe(true);
  });

  it('raises an exception if runInBand and maxWorkers are both specified', () => {
    expect(() => check(argv({maxWorkers: 2, runInBand: true}))).toThrow(
      'Both --runInBand and --maxWorkers were specified',
    );
  });

  it('raises an exception if onlyChanged and watchAll are both specified', () => {
    expect(() => check(argv({onlyChanged: true, watchAll: true}))).toThrow(
      'Both --onlyChanged and --watchAll were specified',
    );
  });

  it('raises an exception if onlyFailures and watchAll are both specified', () => {
    expect(() => check(argv({onlyFailures: true, watchAll: true}))).toThrow(
      'Both --onlyFailures and --watchAll were specified',
    );
  });

  it('raises an exception when lastCommit and watchAll are both specified', () => {
    expect(() => check(argv({lastCommit: true, watchAll: true}))).toThrow(
      'Both --lastCommit and --watchAll were specified',
    );
  });

  test.each([
    [
      '--lastCommit and --changedFilesWithAncestor',
      {changedFilesWithAncestor: true, lastCommit: true},
    ],
    [
      '--lastCommit and --changedSince',
      {changedSince: 'main', lastCommit: true},
    ],
    [
      '--changedFilesWithAncestor and --changedSince',
      {changedFilesWithAncestor: true, changedSince: 'main'},
    ],
    [
      '--lastCommit, --changedFilesWithAncestor, and --changedSince',
      {changedFilesWithAncestor: true, changedSince: 'main', lastCommit: true},
    ],
  ])('raises an exception if %s are specified', (names, options) => {
    expect(() => check(argv(options))).toThrow(
      `${names} were specified, only one is allowed.`,
    );
  });

  test.each([
    {changedSince: 'main', onlyChanged: true},
    {changedSince: 'main', lastCommit: false},
    {changedFilesWithAncestor: false, lastCommit: true},
    {_: ['a.js'], changedSince: 'main', findRelatedTests: true},
  ])('allows one way to choose the changed files: %j', options => {
    expect(check(options as unknown as Config.Argv)).toBe(true);
  });

  it('raises an exception if findRelatedTests is specified with no file paths', () => {
    expect(() =>
      check(
        argv({
          _: [],
          findRelatedTests: true,
        }),
      ),
    ).toThrow(
      'The --findRelatedTests option requires file paths to be specified',
    );
  });

  it('raises an exception if maxWorkers is specified with no number', () => {
    expect(() => check(argv({maxWorkers: undefined}))).toThrow(
      'The --maxWorkers (-w) option requires a number or string to be specified',
    );
  });

  it('allows maxWorkers to be a %', () => {
    expect(() => check(argv({maxWorkers: '50%'}))).not.toThrow();
  });

  test.each(constants.JEST_CONFIG_EXT_ORDER.map(e => e.slice(1)))(
    'allows using "%s" file for --config option',
    ext => {
      expect(() => check(argv({config: `jest.config.${ext}`}))).not.toThrow();
      expect(() =>
        check(argv({config: `../test/test/my_conf.${ext}`})),
      ).not.toThrow();
    },
  );

  it('raises an exception if selectProjects is not provided any project names', () => {
    expect(() => check(argv({selectProjects: []}))).toThrow(
      'The --selectProjects option requires the name of at least one project to be specified.\n',
    );
  });

  it('raises an exception if ignoreProjects is not provided any project names', () => {
    expect(() => check(argv({ignoreProjects: []}))).toThrow(
      'The --ignoreProjects option requires the name of at least one project to be specified.\n',
    );
  });

  it('raises an exception if config is not a valid JSON string', () => {
    expect(() => check(argv({config: 'x:1'}))).toThrow(
      'The --config option requires a JSON string literal, or a file path with one of these extensions: .js, .ts, .mjs, .mts, .cjs, .cts, .json',
    );
  });

  it('checks only the last config if it is repeated', () => {
    const repeated = (...config: Array<string>) =>
      argv({config: config as unknown as string});

    expect(() => check(repeated('jest.config.js', '{}'))).not.toThrow();
    expect(() => check(repeated('x:1', 'jest.config.js'))).not.toThrow();
    expect(() => check(repeated('jest.config.js', 'x:1'))).toThrow(
      'The --config option requires a JSON string literal',
    );
  });

  it('raises an exception if config is not a supported file type', () => {
    const message =
      'The --config option requires a JSON string literal, or a file path with one of these extensions: .js, .ts, .mjs, .mts, .cjs, .cts, .json';

    expect(() => check(argv({config: 'jest.configjs'}))).toThrow(message);
    expect(() => check(argv({config: 'jest.config.exe'}))).toThrow(message);
  });
});

describe('checkBooleanValues', () => {
  it.each([
    ['--ci=1', 'The --ci option must be true or false, but received "1".'],
    ['--ci=tru', '--ci'],
    ['--ci=TRUE', '--ci'],
    ["--ci='true", '--ci'],
    ['--coverage=1', '--coverage'],
    ['--pass-with-no-tests=yes', '--pass-with-no-tests'],
    ['-i=1', 'The -i option must be true or false, but received "1".'],
    ['-bi=1', 'The -i option must be true or false, but received "1".'],
    // Short for `-c -i=1`, not `--ci=1`.
    ['-ci=1', 'The -i option must be true or false, but received "1".'],
    ['-i1', 'The -i option must be true or false, but received "1".'],
    ['-bi1', 'The -i option must be true or false, but received "1".'],
    ['-i-1', 'The -i option must be true or false, but received "-1".'],
    ['-i-', 'The -i option must be true or false, but received "-".'],
    ['-i1.5', 'The -i option must be true or false, but received "1.5".'],
    ['-i1e3', 'The -i option must be true or false, but received "1e3".'],
    ['-i-w=2', 'The -i option must be true or false, but received "-w=2".'],
    // Short for `-n -o=-ci=1`, not `--no-ci=1`.
    ['-no-ci=1', 'The -o option must be true or false, but received "-ci=1".'],
    // For example from a file with Windows line endings.
    [
      '--coverage=true\r',
      String.raw`The --coverage option must be true or false, but received "true\r".`,
    ],
    ['--coverage=true\n', '--coverage'],
    ['--no-coverage=\r', '--no-coverage'],
    [
      '--coverage.enabled=false',
      'The --coverage option must be true or false, but received "--coverage.enabled=false".',
    ],
    ['--updateSnapshot.enabled', '--updateSnapshot'],
    [
      '--no-ci=1',
      'The --no-ci option does not take a value, but received "--no-ci=1".',
    ],
    ['--no-ci=true', '--no-ci'],
    ['--no-ci=', '--no-ci'],
    ['--no-coverage.enabled', '--no-coverage'],
  ])('rejects %j', (arg, message) => {
    expect(() => checkBooleanValues(['foo', arg])).toThrow(message);
  });

  it.each([
    ['--ci'],
    ['--ci=true'],
    ['--ci=false'],
    ["--ci='true'"],
    ['--ci="false"'],
    // For example `--ci=$CI`.
    ['--ci='],
    ['--no-ci'],
    ['--no-pass-with-no-tests'],
    ['--no-color=1'],
    ['-bi=true'],
    ['-iw=2'],
    ['-w2'],
    ['-iw2'],
    ['-t-a'],
    ['-t/a'],
    ['--bail=2'],
    ['--color=always'],
    ['--testTimeout=1'],
    ['--testNamePattern=--ci=1'],
    ['--testNamePattern=a.b'],
    ['--globals.a.b=1'],
    ['a--ci=1'],
  ])('accepts %s', arg => {
    expect(() => checkBooleanValues([arg])).not.toThrow();
  });

  it('ignores arguments after `--`', () => {
    expect(() => checkBooleanValues(['--', '--ci=1'])).not.toThrow();
  });
});

describe('number options', () => {
  it.each([
    'maxConcurrency',
    'openHandlesTimeout',
    'seed',
    'testTimeout',
    'workerGracefulExitTimeout',
  ])('rejects --%s if it is not a number', key => {
    expect(() => check(argv({[key]: NaN}))).toThrow(
      `The --${key} option requires a number.`,
    );
    expect(() => check(argv({[key]: [1, NaN]}))).toThrow(
      `The --${key} option requires a number.`,
    );
    expect(check(argv({[key]: 0}))).toBe(true);
    expect(check(argv({[key]: [1, 2]}))).toBe(true);
  });
});

describe('useLastValues', () => {
  it('uses the last value of an option that takes one', () => {
    const args = {
      coverageProvider: ['v8', 'babel'],
      env: ['jsdom', 'node'],
      seed: [1, 2],
      testEnvironment: ['jsdom', 'node'],
      testNamePattern: ['a', 'b'],
    } as unknown as Config.Argv;
    useLastValues(args);
    expect(args).toMatchObject({
      coverageProvider: 'babel',
      env: 'node',
      seed: 2,
      testEnvironment: 'node',
      testNamePattern: 'b',
    });
  });

  it('keeps every value of a list', () => {
    const lists = {collectCoverageFrom: ['a', 'b'], testMatch: ['a', 'b']};
    const args = {...lists} as unknown as Config.Argv;
    useLastValues(args);
    expect(args).toMatchObject(lists);
  });
});
