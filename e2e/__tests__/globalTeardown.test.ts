/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {tmpdir} from 'os';
import * as path from 'path';
import * as fs from 'graceful-fs';
import {createDirectory} from 'jest-util';
import {cleanup, runYarnInstall, writeFiles} from '../Utils';
import runJest, {runContinuous, json as runWithJson} from '../runJest';

const DIR = path.join(tmpdir(), 'jest-global-teardown');
const project1DIR = path.join(tmpdir(), 'jest-global-teardown-project-1');
const project2DIR = path.join(tmpdir(), 'jest-global-teardown-project-2');
const e2eDir = path.resolve(__dirname, '../global-teardown');
const esmTmpDir = path.join(tmpdir(), 'jest-global-teardown-esm');
const errorDir = path.join(tmpdir(), 'jest-global-teardown-error');

beforeAll(() => {
  runYarnInstall(e2eDir);
});

beforeEach(() => {
  cleanup(DIR);
  cleanup(project1DIR);
  cleanup(project2DIR);
  cleanup(esmTmpDir);
  cleanup(errorDir);
});
afterAll(() => {
  cleanup(DIR);
  cleanup(project1DIR);
  cleanup(project2DIR);
  cleanup(esmTmpDir);
  cleanup(errorDir);
});

test('globalTeardown is triggered once after all test suites', () => {
  createDirectory(DIR);
  const teardownPath = path.resolve(e2eDir, 'teardown.js');
  const result = runWithJson('global-teardown', [
    `--globalTeardown=${teardownPath}`,
    '--testPathPatterns=__tests__',
  ]);

  expect(result.exitCode).toBe(0);
  const files = fs.readdirSync(DIR);
  expect(files).toHaveLength(1);
  const teardown = fs.readFileSync(path.join(DIR, files[0]), 'utf8');
  expect(teardown).toBe('teardown');
});

test('jest throws an error when globalTeardown does not export a function', () => {
  const teardownPath = path.resolve(e2eDir, 'invalidTeardown.js');
  const {exitCode, stderr} = runJest(e2eDir, [
    `--globalTeardown=${teardownPath}`,
    '--testPathPatterns=__tests__',
  ]);

  expect(exitCode).toBe(1);
  expect(stderr).toContain('Jest: Got error running globalTeardown');
  expect(stderr).toContain(
    `globalTeardown file must export a function at ${teardownPath}`,
  );
});

test('globalSetup function gets global config object and project config as parameters', () => {
  const teardownPath = path.resolve(e2eDir, 'teardownWithConfig.js');

  const result = runJest(e2eDir, [
    `--globalTeardown=${teardownPath}`,
    '--testPathPatterns=pass',
    '--cache=true',
  ]);

  expect(result.stdout).toBe("[ 'pass' ]\ntrue");
});

test('should call globalTeardown function of multiple projects', () => {
  const configPath = path.resolve(e2eDir, 'projects.jest.config.js');

  const result = runWithJson('global-teardown', [`--config=${configPath}`]);

  expect(result.exitCode).toBe(0);

  expect(fs.existsSync(DIR)).toBe(true);
  expect(fs.existsSync(project1DIR)).toBe(true);
  expect(fs.existsSync(project2DIR)).toBe(true);
});

test('should not call a globalTeardown of a project if there are no tests to run from this project', () => {
  const configPath = path.resolve(e2eDir, 'projects.jest.config.js');

  const result = runWithJson('global-teardown', [
    `--config=${configPath}`,
    '--testPathPatterns=teardown1',
  ]);

  expect(result.exitCode).toBe(0);

  expect(fs.existsSync(DIR)).toBe(true);
  expect(fs.existsSync(project1DIR)).toBe(true);
  expect(fs.existsSync(project2DIR)).toBe(false);
});

test('globalTeardown works with default export', () => {
  const teardownPath = path.resolve(e2eDir, 'teardownWithDefaultExport.js');

  const result = runJest(e2eDir, [
    `--globalTeardown=${teardownPath}`,
    '--testPathPatterns=pass',
    '--cache=true',
  ]);

  expect(result.stdout).toBe("[ 'pass' ]\ntrue");
});

test('globalTeardown throws with named export', () => {
  const teardownPath = path.resolve(
    e2eDir,
    'invalidTeardownWithNamedExport.js',
  );

  const {exitCode, stderr} = runJest(e2eDir, [
    `--globalTeardown=${teardownPath}`,
    '--testPathPatterns=__tests__',
  ]);

  expect(exitCode).toBe(1);
  expect(stderr).toContain('Jest: Got error running globalTeardown');
  expect(stderr).toContain(
    `globalTeardown file must export a function at ${teardownPath}`,
  );
});

test('globalTeardown works with ESM modules', () => {
  const {exitCode} = runJest('global-teardown-esm', ['--no-cache'], {
    nodeOptions: '--experimental-vm-modules --no-warnings',
  });

  expect(exitCode).toBe(0);
});

describe('after an error', () => {
  // Without this, Jest runs a few fast test files in band.
  const useWorkers = ['--workerIdleMemoryLimit=1GB'];

  const count = (output: string, text: string) => output.split(text).length - 1;

  const teardown = (name: string, error?: string) =>
    `module.exports = () => {
      console.log('teardown ${name}');
      ${error ? `throw new Error('${error}');` : ''}
    };`;

  test.each([
    ['', "test('passes', () => {});", []],
    [
      ' after `--bail`',
      "test('fails', () => { throw new Error('test failed'); });",
      ['--bail'],
    ],
  ])(
    'every globalTeardown runs%s, and every error is reported',
    (_, testCode, args) => {
      const project = (name: string, error?: string) => ({
        [`${name}/a.test.js`]: testCode,
        [`${name}/package.json`]: JSON.stringify({
          jest: {globalTeardown: '<rootDir>/teardown.js'},
        }),
        [`${name}/teardown.js`]: teardown(name, error),
      });
      writeFiles(errorDir, {
        ...project('one', 'one failed'),
        ...project('two'),
        ...project('three', 'three failed'),
        'package.json': JSON.stringify({
          jest: {
            projects: ['<rootDir>/one', '<rootDir>/two', '<rootDir>/three'],
          },
        }),
      });

      const {exitCode, stderr, stdout} = runJest(errorDir, args);

      expect(stdout.split('\n').sort()).toEqual([
        'teardown one',
        'teardown three',
        'teardown two',
      ]);
      expect(stderr).toMatch(/globalTeardown - .*reason: one failed/);
      expect(stderr).toMatch(/one[/\\]teardown\.js:3:/);
      expect(stderr).toMatch(/globalTeardown - .*reason: three failed/);
      expect(stderr).toMatch(/three[/\\]teardown\.js:3:/);
      expect(exitCode).toBe(1);
    },
  );

  test.each([
    ['in band', ['--runInBand']],
    ['with a worker', ['--maxWorkers=1', ...useWorkers]],
    ['with two workers', ['--maxWorkers=2', ...useWorkers]],
  ])('it runs once if it throws after `--bail` %s', (_, args) => {
    writeFiles(errorDir, {
      'a.test.js': "test('fails', () => { throw new Error('test failed'); });",
      'b.test.js': "test('fails', () => { throw new Error('test failed'); });",
      'package.json': JSON.stringify({
        jest: {
          globalTeardown: '<rootDir>/teardown.js',
          testFailureExitCode: 3,
        },
      }),
      'teardown.js': teardown('ran', 'teardown failed'),
    });

    const {exitCode, stderr, stdout} = runJest(errorDir, ['--bail', ...args]);

    expect(stdout).toBe('teardown ran');
    expect(count(stderr, 'reason: teardown failed')).toBe(1);
    expect(stderr).toContain('teardown.js:3:');
    expect(exitCode).toBe(1);
  });

  test('it runs once if another test file fails while it runs after `--bail`', () => {
    writeFiles(errorDir, {
      'a.test.js': "test('fails', () => { throw new Error('test failed'); });",
      'b.test.js': "test('fails', () => { throw new Error('test failed'); });",
      'package.json': JSON.stringify({
        jest: {
          globalTeardown: '<rootDir>/teardown.js',
          testFailureExitCode: 3,
        },
      }),
      'teardown.js': `module.exports = async () => {
        console.log('teardown started');
        await new Promise(resolve => setTimeout(resolve, 1000));
        console.log('teardown finished');
      };`,
    });

    const {exitCode, stdout} = runJest(errorDir, [
      '--bail',
      '--maxWorkers=2',
      ...useWorkers,
    ]);

    expect(stdout).toBe('teardown started\nteardown finished');
    expect(exitCode).toBe(3);
  });

  test.each([
    {
      name: 'throws a frozen error',
      teardownCode:
        "module.exports = () => {\n  throw Object.freeze(new TypeError('one failed'));\n};",
      transformCode: '',
      // Where it was thrown, not where Jest copied it.
      where: /TypeError: Jest: Got error .*\n\s+at .*one[/\\]teardown\.js:2:/,
    },
    {
      name: 'throws a value that cannot be printed',
      reason: /a value that cannot be printed/,
      teardownCode:
        "module.exports = () => { throw {toJSON() { throw new Error('no'); }}; };",
      transformCode: '',
    },
    {
      name: 'has a transformer that cannot be loaded',
      teardownCode: 'module.exports = () => {};',
      transformCode: "throw new Error('one failed');",
    },
  ])('the others run if one $name', testCase => {
    const {
      reason = /one failed/,
      teardownCode,
      transformCode,
      where,
    } = testCase;
    writeFiles(errorDir, {
      'one/a.test.js': "test('passes', () => {});",
      'one/package.json': JSON.stringify({
        jest: {
          globalTeardown: '<rootDir>/teardown.js',
          transform: transformCode ? {js$: '<rootDir>/transform.js'} : {},
        },
      }),
      'one/teardown.js': teardownCode,
      'one/transform.js': transformCode,
      'package.json': JSON.stringify({
        jest: {projects: ['<rootDir>/one', '<rootDir>/two']},
      }),
      'two/a.test.js': "test('passes', () => {});",
      'two/package.json': JSON.stringify({
        jest: {globalTeardown: '<rootDir>/teardown.js'},
      }),
      'two/teardown.js': teardown('two'),
    });

    const {exitCode, stderr, stdout} = runJest(errorDir);

    expect(stdout).toBe('teardown two');
    expect(stderr).toMatch(
      new RegExp(`globalTeardown - .*reason: .*${reason.source}`),
    );
    if (where) {
      expect(stderr).toMatch(where);
    }
    expect(exitCode).toBe(1);
  });

  const writeReporterThatThrows = (value: string, teardownError?: string) =>
    writeFiles(errorDir, {
      'a.test.js': "test('fails', () => { throw new Error('test failed'); });",
      'package.json': JSON.stringify({
        jest: {
          globalTeardown: '<rootDir>/teardown.js',
          reporters: ['<rootDir>/reporter.js'],
          testFailureExitCode: 3,
        },
      }),
      'reporter.js': `module.exports = class {
        onRunComplete() {
          throw ${value};
        }
      };`,
      'teardown.js': teardown('ran', teardownError),
    });

  describe.each([
    ['', [], 1],
    [' after `--bail`', ['--bail'], 3],
  ])('if a reporter throws%s', (_, args, reporterExitCode) => {
    test('it runs', () => {
      writeReporterThatThrows("new Error('reporter failed')");

      const {exitCode, stderr, stdout} = runJest(errorDir, args);

      expect(stdout).toBe('teardown ran');
      expect(count(stderr, 'reporter failed')).toBe(1);
      expect(stderr).toContain('reporter.js:3:');
      expect(exitCode).toBe(reporterExitCode);
    });

    test('it runs, and both errors are reported', () => {
      writeReporterThatThrows(
        "new Error('reporter failed')",
        'teardown failed',
      );

      const {exitCode, stderr, stdout} = runJest(errorDir, args);

      expect(stdout).toBe('teardown ran');
      expect(count(stderr, 'reporter failed')).toBe(1);
      expect(stderr).toContain('reporter.js:3:');
      expect(count(stderr, 'reason: teardown failed')).toBe(1);
      expect(stderr).toContain('teardown.js:3:');
      expect(exitCode).toBe(1);
    });

    test('it runs, and a value that is not an error is reported', () => {
      writeReporterThatThrows("'reporter failed'");

      const {exitCode, stderr, stdout} = runJest(errorDir, args);

      expect(stdout).toBe('teardown ran');
      expect(count(stderr, 'reporter failed')).toBe(1);
      expect(exitCode).toBe(reporterExitCode);
    });
  });

  test('it runs in watch mode, and both errors are reported', async () => {
    writeReporterThatThrows("new Error('reporter failed')", 'teardown failed');

    const testRun = runContinuous(errorDir, ['--watchAll', '--no-watchman']);
    await testRun.waitUntil(({stderr}) => stderr.includes('teardown.js:3:'));
    const {stderr, stdout} = testRun.getCurrentOutput();
    await testRun.end();

    expect(stdout.trim()).toBe('teardown ran');
    // In the message and in the code frame.
    expect(count(stderr, 'reporter failed')).toBe(2);
    expect(stderr).toContain('reporter.js:3:');
    expect(count(stderr, 'reason: teardown failed')).toBe(1);
  });
});
