/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 */

import type {Config} from '@jest/types';
import {constants} from 'jest-config';
import {check} from '../args';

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

  it.each(['', 'coverage', 'results'])(
    'accepts %j as the value of saveShard',
    saveShard => {
      expect(check(argv({saveShard, shard: '1/2'}))).toBe(true);
    },
  );

  it('raises an exception if saveShard has another value', () => {
    expect(() => check(argv({saveShard: 'src', shard: '1/2'}))).toThrow(
      'takes no value, "coverage" or "results", but received "src"',
    );
  });

  it('raises an exception if saveShard is specified without shard', () => {
    expect(() => check(argv({saveShard: ''}))).toThrow(
      'The --saveShard option requires --shard to be specified',
    );
  });

  it('raises an exception if mergeShards and shard are both specified', () => {
    expect(() => check(argv({mergeShards: true, shard: '1/2'}))).toThrow(
      'Both --mergeShards and --shard were specified',
    );
  });

  it.each(['watch', 'watchAll', 'listTests', 'collectTests'])(
    'raises an exception if saveShard or mergeShards is specified with %s',
    key => {
      expect(() =>
        check(argv({[key]: true, saveShard: '', shard: '1/2'})),
      ).toThrow(`Both --saveShard and --${key} were specified`);
      expect(() => check(argv({[key]: true, mergeShards: true}))).toThrow(
        `Both --mergeShards and --${key} were specified`,
      );
    },
  );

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

  it('raises an exception if config is not a supported file type', () => {
    const message =
      'The --config option requires a JSON string literal, or a file path with one of these extensions: .js, .ts, .mjs, .mts, .cjs, .cts, .json';

    expect(() => check(argv({config: 'jest.configjs'}))).toThrow(message);
    expect(() => check(argv({config: 'jest.config.exe'}))).toThrow(message);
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
