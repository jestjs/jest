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
import {cleanup, writeFiles} from '../Utils';
import runJest from '../runJest';

const DIR = path.resolve(tmpdir(), 'test-failure-exit-code-test');

beforeEach(() => cleanup(DIR));
afterAll(() => cleanup(DIR));

test('exits with a specified code when test fail', () => {
  writeFiles(DIR, {
    '__tests__/test.test.js': "test('test', () => { expect(1).toBe(2); });",
    'package.json': JSON.stringify({
      jest: {testEnvironment: 'node', testFailureExitCode: 99},
    }),
  });

  let {exitCode} = runJest(DIR);
  expect(exitCode).toBe(99);

  ({exitCode} = runJest(DIR, ['--testFailureExitCode', '77']));
  expect(exitCode).toBe(77);

  writeFiles(DIR, {
    '__tests__/test.test.js': "test('test', () => { expect(1).toBe(2); });",
    'package.json': JSON.stringify({
      jest: {testEnvironment: 'node'},
    }),
  });
  ({exitCode} = runJest(DIR));
  expect(exitCode).toBe(1);
});

test.each(['--runInBand', '--maxWorkers=2'])(
  'bail writes coverage and tears down once with redirected stdout (%s)',
  mode => {
    writeFiles(DIR, {
      'alsoUntested.js': 'module.exports = 43;',
      'fail.test.js': `
        test('fails', () => {
          require('fs').writeFileSync('testPid', String(process.pid));
          expect(1).toBe(2);
        });
      `,
      'package.json': JSON.stringify({
        jest: {
          collectCoverageFrom: ['untested.js', 'alsoUntested.js'],
          coverageReporters: ['json-summary'],
          globalTeardown: '<rootDir>/teardown.js',
          testFailureExitCode: 77,
        },
      }),
      'pass.test.js': "test('passes', () => {});",
      'teardown.js': `
        module.exports = () => require('fs').appendFileSync('calls', 'teardown');
      `,
      'untested.js': 'module.exports = 42;',
    });

    const stdout = fs.openSync(path.join(DIR, 'stdout'), 'w');
    try {
      const {pid, status} = spawnSync(
        process.execPath,
        [
          path.resolve(__dirname, '../../packages/jest-cli/bin/jest.js'),
          '--bail',
          '--coverage',
          '--no-cache',
          mode,
        ],
        {cwd: DIR, stdio: ['ignore', stdout, 'pipe']},
      );
      expect(status).toBe(77);
      const testPid = fs.readFileSync(path.join(DIR, 'testPid'), 'utf8');
      expect(testPid === String(pid)).toBe(mode === '--runInBand');
    } finally {
      fs.closeSync(stdout);
    }
    expect(fs.readFileSync(path.join(DIR, 'calls'), 'utf8')).toBe('teardown');
    const summary = path.join(DIR, 'coverage', 'coverage-summary.json');
    const coverage = fs.readFileSync(summary, 'utf8');
    expect(coverage).toContain('untested.js');
    expect(coverage).toContain('alsoUntested.js');
  },
);

test('bail ends the process while a timer of the failed test is running', () => {
  writeFiles(DIR, {
    'package.json': JSON.stringify({jest: {testFailureExitCode: 77}}),
    'test.test.js': `
      test('fails', () => {
        setInterval(() => {}, 1000);
        expect(1).toBe(2);
      });
    `,
  });

  const {exitCode} = runJest(DIR, ['--bail', '--runInBand'], {
    timeout: 30_000,
  });

  expect(exitCode).toBe(77);
});

test('bail skips the results processor, the JSON output and the timing cache', () => {
  writeFiles(DIR, {
    'package.json': JSON.stringify({
      jest: {
        cacheDirectory: '<rootDir>/cache',
        testResultsProcessor: '<rootDir>/processor.js',
      },
    }),
    'processor.js': `
      module.exports = results => {
        require('fs').writeFileSync('processed', '');
        return results;
      };
    `,
    'test.test.js': "test('fails', () => { expect(1).toBe(2); });",
  });
  const writtenFiles = () => [
    ...fs
      .readdirSync(DIR)
      .filter(name => ['out.json', 'processed'].includes(name)),
    ...fs
      .readdirSync(path.join(DIR, 'cache'))
      .filter(name => name.startsWith('perf-cache'))
      .map(() => 'perf-cache'),
  ];
  const args = ['--json', '--outputFile=out.json'];

  runJest(DIR, [...args, '--bail']);
  expect(writtenFiles()).toEqual([]);

  runJest(DIR, args);
  expect(writtenFiles()).toEqual(['out.json', 'processed', 'perf-cache']);
});

test.each([
  ['a reporter throws', ''],
  [
    'a reporter and globalTeardown throw',
    "throw new Error('teardown failed');",
  ],
])('bail exits with 1 if %s', (_, teardownError) => {
  writeFiles(DIR, {
    'package.json': JSON.stringify({
      jest: {
        globalTeardown: '<rootDir>/teardown.js',
        reporters: ['<rootDir>/reporter.js'],
        testFailureExitCode: 77,
      },
    }),
    'reporter.js': `
      module.exports = class {
        onRunComplete() {
          throw new Error('reporter failed');
        }
      };
    `,
    'teardown.js': `
      module.exports = () => {
        require('fs').appendFileSync('calls', 'teardown');
        ${teardownError}
      };
    `,
    'test.test.js': "test('fails', () => { expect(1).toBe(2); });",
  });

  const {exitCode, stderr} = runJest(DIR, ['--bail']);

  expect(fs.readFileSync(path.join(DIR, 'calls'), 'utf8')).toBe('teardown');
  expect(stderr.match(/Error: reporter failed/g)).toHaveLength(1);
  expect(stderr.includes('teardown failed')).toBe(teardownError !== '');
  expect(exitCode).toBe(1);
});

test.each([false, true])(
  'bail finishes globalTeardown if a custom runner does not await its callbacks (supportsEventEmitters=%s)',
  supportsEventEmitters => {
    writeFiles(DIR, {
      'package.json': JSON.stringify({
        jest: {
          globalTeardown: '<rootDir>/teardown.js',
          runner: '<rootDir>/runner.js',
          testFailureExitCode: 77,
        },
      }),
      'runner.js': `
        const {createEmptyTestResult} = require(${JSON.stringify(
          require.resolve('@jest/test-result'),
        )});

        module.exports = class {
          supportsEventEmitters = ${supportsEventEmitters};
          listeners = new Map();

          on(name, listener) {
            this.listeners.set(name, listener);
            return () => this.listeners.delete(name);
          }

          async emit(name, data) {
            await this.listeners.get(name)?.(data);
          }

          async runTests([test], watcher, onStart, onResult) {
            const start = this.supportsEventEmitters
              ? () => this.emit('test-file-start', [test])
              : () => onStart(test);
            const report = this.supportsEventEmitters
              ? result => this.emit('test-file-success', [test, result])
              : result => onResult(test, result);
            report({
              ...createEmptyTestResult(),
              failureMessage: 'failed',
              numFailingTests: 1,
              testFilePath: test.path,
              testResults: [
                {ancestorTitles: [], failureMessages: [], status: 'failed', title: 'fails'},
              ],
            });
            setTimeout(start, 200);
          }
        };
      `,
      'teardown.js': `
        module.exports = async () => {
          await new Promise(resolve => setTimeout(resolve, 500));
          require('fs').writeFileSync('calls', 'teardown');
        };
      `,
      'test.test.js': '',
    });

    const {exitCode} = runJest(DIR, ['--bail']);

    expect(fs.existsSync(path.join(DIR, 'calls'))).toBe(true);
    expect(exitCode).toBe(77);
  },
);

test('a custom runner that interrupts a passing run does not exit as a bail', () => {
  writeFiles(DIR, {
    'package.json': JSON.stringify({
      jest: {runner: '<rootDir>/runner.js', testFailureExitCode: 77},
    }),
    'runner.js': `
      module.exports = class {
        runTests(tests, watcher) {
          return watcher.setState({interrupted: true});
        }
      };
    `,
    'test.test.js': '',
  });

  const {exitCode, stderr} = runJest(DIR, ['--bail']);

  expect(stderr).toContain('Test run was interrupted.');
  expect(exitCode).toBe(0);
});

test('bail ends a run that a reporter started', () => {
  writeFiles(DIR, {
    'package.json': JSON.stringify({
      jest: {reporters: ['<rootDir>/reporter.js'], testFailureExitCode: 77},
    }),
    'reporter.js': `
      const fs = require('fs');
      const path = require('path');

      module.exports = class {
        constructor(globalConfig, _options, context) {
          this.startRun = () => context.startRun(globalConfig);
        }

        async onRunComplete(_contexts, {numFailedTests}) {
          if (numFailedTests === 0) {
            fs.writeFileSync(
              path.join(__dirname, 'test.test.js'),
              "test('fails', () => { expect(1).toBe(2); });",
            );
            await this.startRun();
            fs.writeFileSync(path.join(__dirname, 'returned'), '');
          }
        }
      };
    `,
    'test.test.js': "test('passes', () => {});",
  });

  const {exitCode} = runJest(DIR, ['--bail']);

  expect(fs.existsSync(path.join(DIR, 'returned'))).toBe(false);
  expect(exitCode).toBe(77);
});

test('exits with a specified code when bailing from a failed test', () => {
  writeFiles(DIR, {
    '__tests__/test.test.js': "test('test', () => { expect(1).toBe(2); });",
    '__tests__/test2.test.js': "test('test2', () => { expect(1).toBe(2); });",
    'package.json': JSON.stringify({
      jest: {testEnvironment: 'node', testFailureExitCode: 99},
    }),
  });

  let {exitCode} = runJest(DIR, ['--bail']);
  expect(exitCode).toBe(99);

  ({exitCode} = runJest(DIR, ['--bail', '--testFailureExitCode', '77']));
  expect(exitCode).toBe(77);

  writeFiles(DIR, {
    '__tests__/test.test.js': "test('test', () => { expect(1).toBe(2); });",
    '__tests__/test2.test.js': "test('test2', () => { expect(1).toBe(2); });",
    'package.json': JSON.stringify({
      jest: {testEnvironment: 'node'},
    }),
  });
  ({exitCode} = runJest(DIR));
  expect(exitCode).toBe(1);
});
