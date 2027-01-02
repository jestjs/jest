/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {tmpdir} from 'os';
import * as path from 'path';
import execa from 'execa';
import {cleanup, extractSummary, writeFiles} from '../Utils';
import runJest from '../runJest';

const DIR = path.resolve(tmpdir(), 'custom-reporters-test-dir');

beforeEach(() => cleanup(DIR));
afterEach(() => cleanup(DIR));

describe('Custom Reporters Integration', () => {
  test('valid string format for adding reporters', () => {
    const reporterConfig = {
      reporters: ['<rootDir>/reporters/TestReporter.js'],
    };

    const {exitCode} = runJest('custom-reporters', [
      '--config',
      JSON.stringify(reporterConfig),
      'add.test.js',
    ]);

    expect(exitCode).toBe(0);
  });

  test('valid array format for adding reporters', () => {
    const reporterConfig = {
      reporters: [
        ['<rootDir>/reporters/TestReporter.js', {'Aaron Abramov': 'Awesome'}],
      ],
    };

    const {exitCode, stdout} = runJest('custom-reporters', [
      '--config',
      JSON.stringify(reporterConfig),
      'add.test.js',
    ]);

    expect(stdout).toMatchSnapshot();
    expect(exitCode).toBe(0);
  });

  test('invalid format for adding reporters', () => {
    const reporterConfig = {
      reporters: [[3_243_242]],
    };

    const {exitCode, stderr} = runJest('custom-reporters', [
      '--config',
      JSON.stringify(reporterConfig),
      'add.test.js',
    ]);

    expect(exitCode).toBe(1);
    expect(stderr).toMatchSnapshot();
  });

  test('default reporters enabled', () => {
    const {stderr, stdout, exitCode} = runJest('custom-reporters', [
      '--config',
      JSON.stringify({
        reporters: ['default', '<rootDir>/reporters/TestReporter.js'],
      }),
      'add.test.js',
    ]);

    const {summary, rest} = extractSummary(stderr);
    const parsedJSON = JSON.parse(stdout);

    expect(exitCode).toBe(0);
    expect(rest).toMatchSnapshot();
    expect(summary).toMatchSnapshot();
    expect(parsedJSON).toMatchSnapshot();
  });

  test('TestReporter with all tests passing', () => {
    const {stdout, exitCode, stderr} = runJest('custom-reporters', [
      'add.test.js',
    ]);

    const parsedJSON = JSON.parse(stdout);

    expect(exitCode).toBe(0);
    expect(stderr).toBe('');
    expect(parsedJSON).toMatchSnapshot();
  });

  test('TestReporter with all tests failing', () => {
    const {stdout, exitCode, stderr} = runJest('custom-reporters', [
      'addFail.test.js',
    ]);

    const parsedJSON = JSON.parse(stdout);

    expect(exitCode).toBe(1);
    expect(stderr).toBe('');
    expect(parsedJSON).toMatchSnapshot();
  });

  test('IncompleteReporter for flexibility', () => {
    const {stderr, stdout, exitCode} = runJest('custom-reporters', [
      '--no-cache',
      '--config',
      JSON.stringify({
        reporters: ['<rootDir>/reporters/IncompleteReporter.js'],
      }),
      'add.test.js',
    ]);

    expect(exitCode).toBe(0);
    expect(stderr).toBe('');

    expect(stdout).toMatchSnapshot();
  });

  test('reporters can be default exports', () => {
    const {stderr, stdout, exitCode} = runJest('custom-reporters', [
      '--no-cache',
      '--config',
      JSON.stringify({
        reporters: ['<rootDir>/reporters/DefaultExportReporter.js'],
      }),
      'add.test.js',
    ]);

    expect(stderr).toBe('');
    expect(exitCode).toBe(0);
    expect(stdout).toMatchSnapshot();
  });

  test('prints reporter errors', () => {
    writeFiles(DIR, {
      '__tests__/test.test.js': "test('test', () => {});",
      'package.json': JSON.stringify({
        jest: {
          reporters: ['default', '<rootDir>/reporter.js'],
        },
      }),
      'reporter.js': `
        'use strict';
        module.exports = class Reporter {
          onRunStart() {
            throw new Error('ON_RUN_START_ERROR');
          }
        };
      `,
    });

    const {stderr, exitCode} = runJest(DIR);
    expect(stderr).toMatch(/ON_RUN_START_ERROR/);
    expect(exitCode).toBe(1);
  });

  test.each([
    ['in band', '--runInBand'],
    ['in workers', '--maxWorkers=2'],
  ])('fails the run if `onTestResult` throws %s', (_, arg) => {
    writeFiles(DIR, {
      '__tests__/a.test.js': "test('a', () => {});",
      '__tests__/b.test.js': "test('b', () => {});",
      '__tests__/c.test.js': "test('c', () => {});",
      'package.json': JSON.stringify({
        jest: {reporters: ['<rootDir>/reporter.js']},
      }),
      'reporter.js': `
        'use strict';
        module.exports = class Reporter {
          onTestResult() {
            throw new Error('ON_TEST_RESULT_ERROR');
          }
        };
      `,
    });

    const {stderr, exitCode} = runJest(DIR, [arg]);
    expect(stderr).toMatch(/ON_TEST_RESULT_ERROR/);
    expect(exitCode).toBe(1);
  });

  test.each([
    ['exits with code 1', '', 1],
    ['keeps an exit code that is already set', 'process.exitCode = 7;', 7],
  ])(
    '%s if the process ends while Jest waits for a reporter',
    (_, setExitCode, expectedExitCode) => {
      writeFiles(DIR, {
        '__tests__/test.test.js': "test('test', () => {});",
        'package.json': JSON.stringify({
          jest: {reporters: ['<rootDir>/reporter.js']},
        }),
        'reporter.js': `
          'use strict';
          module.exports = class Reporter {
            onTestResult() {
              ${setExitCode}
              return new Promise(() => {});
            }
          };
        `,
      });

      const {stderr, exitCode} = runJest(DIR, ['--runInBand']);
      expect(stderr).toContain(
        'The process ended before the test run finished.',
      );
      expect(exitCode).toBe(expectedExitCode);
    },
  );

  test('supports reporter written in ESM', () => {
    writeFiles(DIR, {
      '__tests__/test.test.js': "test('test', () => {});",
      'package.json': JSON.stringify({
        jest: {
          reporters: ['default', '<rootDir>/reporter.mjs'],
        },
      }),
      'reporter.mjs': `
        export default class Reporter {
          onRunStart() {
            throw new Error('ON_RUN_START_ERROR');
          }
        };
      `,
    });

    const {stderr, exitCode} = runJest(DIR);
    expect(stderr).toMatch(/ON_RUN_START_ERROR/);
    expect(exitCode).toBe(1);
  });

  test.each`
    method             | reporters                       | bail
    ${'constructor'}   | ${['default', './reporter.js']} | ${0}
    ${'onRunStart'}    | ${['default', './reporter.js']} | ${0}
    ${'onRunComplete'} | ${['./reporter.js', 'default']} | ${0}
    ${'onRunComplete'} | ${['./reporter.js', 'default']} | ${1}
  `(
    'releases stdout and the process when `$method` throws with reporters $reporters and bail $bail',
    ({method, reporters, bail}) => {
      writeFiles(DIR, {
        '__tests__/test.test.js': `test('test', () => {
          expect(${bail}).toBe(0);
        });`,
        'package.json': JSON.stringify({jest: {bail, reporters}}),
        'reporter.js': `module.exports = class Reporter {
          ${method}() {
            throw new Error('REPORTER_ERROR');
          }
        };`,
        'run.js': `
          const {runCLI} = require(${JSON.stringify(
            require.resolve('@jest/core'),
          )});
          let stdout = '';
          process.stdout.write = chunk => {
            stdout += chunk;
            return true;
          };
          runCLI({verbose: false}, [__dirname]).catch(error => {
            stdout = '';
            process.stdout.write('written after the run');
            console.error(JSON.stringify({message: error.message, stdout}));
          });
        `,
      });

      const {exitCode, stderr, timedOut} = execa.sync(
        process.execPath,
        ['run.js'],
        {cwd: DIR, reject: false, timeout: 20_000},
      );

      const result = JSON.parse(stderr.trim().split('\n').at(-1)!);
      expect({...result, exitCode, timedOut}).toEqual({
        exitCode: 0,
        message: expect.stringContaining('REPORTER_ERROR'),
        stdout: 'written after the run',
        timedOut: false,
      });
    },
  );
});
