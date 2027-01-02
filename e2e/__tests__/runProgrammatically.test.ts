/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {resolve} from 'path';
import {run} from '../Utils';

const dir = resolve(__dirname, '..', 'run-programmatically');

test('run Jest programmatically cjs', () => {
  const {stdout} = run('node cjs.js --version', dir);
  expect(stdout).toMatch(/\d{2}(?:\.\d{1,2}){2}\S*-dev$/);
});

test('run Jest programmatically esm', () => {
  const {stdout} = run('node index.js --version', dir);
  expect(stdout).toMatch(/\d{2}(?:\.\d{1,2}){2}\S*-dev$/);
});

describe('buildArgv', () => {
  const buildArgv = (args: string) =>
    JSON.parse(run(`node build-argv.js ${args}`, dir).stdout);

  test('uses the last value when maxWorkers is specified multiple times', () => {
    const argv = buildArgv('--maxWorkers=50% --maxWorkers=7');
    expect(argv.maxWorkers).toBe('7');
  });

  test('preserves repeated values for array options', () => {
    const argv = buildArgv('--reporters=default --reporters=summary');
    expect(argv.reporters).toEqual(['default', 'summary']);
  });

  test('uses the last value when maxWorkers is specified with its alias', () => {
    const argv = buildArgv('--maxWorkers=50% -w 7');
    expect(argv.maxWorkers).toBe('7');
  });

  test('uses the last value of other options that take one', () => {
    const argv = buildArgv('-t a --testNamePattern=b --seed=1 --seed=2');
    expect(argv).toMatchObject({seed: 2, t: 'b', testNamePattern: 'b'});
  });

  test.each([
    ['--config=jest.config.js --config={}', '{}'],
    ['--config={} --config=jest.config.js', 'jest.config.js'],
    ['-c jest.config.js --config={}', '{}'],
  ])('uses the last config with %s', (args, config) => {
    expect(buildArgv(args)).toMatchObject({c: config, config});
  });

  test.each([
    ['--bail', true],
    ['--bail=2', 2],
    ['-b 2', 2],
    ['-b0', 0],
    ['--bail=2 --no-bail', false],
  ])('returns the same value for bail and its alias with %s', (args, bail) => {
    expect(buildArgv(args)).toMatchObject({b: bail, bail});
  });

  test('returns only camelcased args', () => {
    const argv = buildArgv('--clear-mocks');
    expect(argv).not.toHaveProperty('clear-mocks');
    expect(argv).toHaveProperty('clearMocks', true);
  });
});
