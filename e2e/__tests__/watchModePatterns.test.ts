/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {tmpdir} from 'os';
import * as path from 'path';
import {cleanup, extractSummaries, writeFiles} from '../Utils';
import runJest from '../runJest';

const DIR = path.resolve(tmpdir(), 'watch-mode-patterns');
const pluginPath = path.resolve(__dirname, '../MockStdinWatchPlugin');

beforeEach(() => cleanup(DIR));
afterAll(() => cleanup(DIR));

const setupFiles = (
  input: Array<{keys: Array<string>}>,
  otherPlugins: Array<string> = [],
) => {
  writeFiles(DIR, {
    '__tests__/bar.spec.js': `
      test('bar 1', () => { expect('bar').toBe('bar'); });
      test('bar 2', () => { expect('bar').toBe('bar'); });
    `,
    '__tests__/foo.spec.js': `
      test('foo 1', () => { expect('foo').toBe('foo'); });
      test('foo 2', () => { expect('foo').toBe('foo'); });
    `,
    'package.json': JSON.stringify({
      jest: {
        testEnvironment: 'node',
        watchPlugins: [[pluginPath, {input}], ...otherPlugins],
      },
    }),
  });
};

test('can press "p" to filter by file name', () => {
  const input = [{keys: ['p', 'b', 'a', 'r', '\r']}, {keys: ['q']}];
  setupFiles(input);

  const {exitCode, stdout, stderr} = runJest(DIR, [
    '--no-watchman',
    '--watchAll',
  ]);
  const results = extractSummaries(stderr);

  expect(stdout).toMatchSnapshot();
  expect(results).toHaveLength(2);
  for (const {rest, summary} of results) {
    expect(rest).toMatchSnapshot('test results');
    expect(summary).toMatchSnapshot('test summary');
  }
  expect(exitCode).toBe(0);
});

test('can press "t" to filter by test name', () => {
  const input = [{keys: ['t', '2', '\r']}, {keys: ['q']}];
  setupFiles(input);

  const {exitCode, stdout, stderr} = runJest(DIR, [
    '--no-watchman',
    '--watchAll',
  ]);
  const results = extractSummaries(stderr);

  expect(stdout).toMatchSnapshot();
  expect(results).toHaveLength(2);
  for (const {rest, summary} of results) {
    expect(rest).toMatchSnapshot('test results');
    expect(summary).toMatchSnapshot('test summary');
  }
  expect(exitCode).toBe(0);
});

test.each(['--findRelatedTests', '--runTestsByPath'])(
  'can press "a" to run all tests after starting with %s',
  flag => {
    setupFiles([{keys: ['a']}, {keys: ['q']}]);

    const {exitCode, stderr} = runJest(DIR, [
      '--no-watchman',
      '--watchAll',
      flag,
      '__tests__/bar.spec.js',
    ]);
    const [firstRun, secondRun] = extractSummaries(stderr);

    expect(firstRun.rest).not.toContain('foo.spec.js');
    expect(secondRun.rest).toContain('bar.spec.js');
    expect(secondRun.rest).toContain('foo.spec.js');
    expect(secondRun.summary).toContain('Ran all test suites.');
    expect(exitCode).toBe(0);
  },
);

test.each(['--findRelatedTests', '--runTestsByPath'])(
  'can press "p" to run other tests after starting with %s',
  flag => {
    setupFiles([{keys: ['p', 'f', 'o', 'o', '\r']}, {keys: ['q']}]);

    const {exitCode, stderr} = runJest(DIR, [
      '--no-watchman',
      '--watchAll',
      flag,
      '__tests__/bar.spec.js',
    ]);
    const [firstRun, secondRun] = extractSummaries(stderr);

    expect(firstRun.rest).not.toContain('foo.spec.js');
    expect(secondRun.rest).not.toContain('bar.spec.js');
    expect(secondRun.rest).toContain('foo.spec.js');
    expect(secondRun.summary).toContain('Ran all test suites matching foo.');
    expect(exitCode).toBe(0);
  },
);

test.each(['--findRelatedTests', '--runTestsByPath'])(
  'a watch plugin can set a pattern to run other tests after starting with %s',
  flag => {
    setupFiles([{keys: ['x']}, {keys: ['q']}], ['<rootDir>/foo-plugin.js']);
    writeFiles(DIR, {
      'foo-plugin.js': `
        module.exports = class FooPlugin {
          getUsageInfo() {
            return {key: 'x', prompt: 'run foo'};
          }
          async run(globalConfig, updateConfigAndRun) {
            updateConfigAndRun({mode: 'watch', testPathPatterns: ['foo.spec']});
          }
        };
      `,
    });

    const {exitCode, stderr} = runJest(DIR, [
      '--no-watchman',
      '--watchAll',
      flag,
      '__tests__/bar.spec.js',
    ]);
    const [firstRun, secondRun] = extractSummaries(stderr);

    expect(firstRun.rest).not.toContain('foo.spec.js');
    expect(secondRun.rest).not.toContain('bar.spec.js');
    expect(secondRun.rest).toContain('foo.spec.js');
    expect(exitCode).toBe(0);
  },
);

test.each([
  ['failing tests', "expect('a').toBe('b')"],
  ['failing snapshots', "expect('a').toMatchInlineSnapshot('b')"],
])(
  'can press "i" to run one file at a time of the %s after starting with file paths',
  (_, assertion) => {
    setupFiles([{keys: ['i']}, {keys: ['s']}, {keys: ['\u0003']}]);
    writeFiles(DIR, {
      '__tests__/[id].spec.js': `test('fails', () => { ${assertion}; });`,
      '__tests__/bar.spec.js': `test('fails', () => { ${assertion}; });`,
    });

    const {stderr} = runJest(DIR, [
      '--ci',
      '--no-watchman',
      '--watchAll',
      '--runTestsByPath',
      '__tests__/bar.spec.js',
      '__tests__/[id].spec.js',
    ]);
    const [firstRun, secondRun, thirdRun] = extractSummaries(stderr);

    expect(firstRun.summary).toContain('Test Suites: 2 failed, 2 total');
    expect(secondRun.summary).toContain('Test Suites: 1 failed, 1 total');
    expect(thirdRun.summary).toContain('Test Suites: 1 failed, 1 total');
  },
);
