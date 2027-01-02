/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {tmpdir} from 'os';
import * as path from 'path';
import execa from 'execa';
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

test('exits with code 1 if the process ends while Jest waits for globalTeardown', () => {
  writeFiles(DIR, {
    '__tests__/test.test.js': "test('test', () => {});",
    'package.json': JSON.stringify({
      jest: {globalTeardown: '<rootDir>/teardown.js'},
    }),
    'teardown.js': 'module.exports = () => new Promise(() => {});',
  });

  const {stderr, exitCode} = runJest(DIR);
  expect(stderr).toContain('The process ended before the test run finished.');
  expect(exitCode).toBe(1);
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
      expect(count(stderr, 'one failed')).toBe(1);
      expect(count(stderr, 'three failed')).toBe(1);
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

  test.each([
    ['a frozen error', "Object.freeze(new Error('one failed'))"],
    ['a string', "'one failed'"],
  ])('%s is printed once if another one throws too', (_, value) => {
    writeFiles(errorDir, {
      'one/a.test.js': "test('passes', () => {});",
      'one/package.json': JSON.stringify({
        jest: {globalTeardown: '<rootDir>/teardown.js'},
      }),
      'one/teardown.js': `module.exports = () => { throw ${value}; };`,
      'package.json': JSON.stringify({
        jest: {projects: ['<rootDir>/one', '<rootDir>/two']},
      }),
      'two/a.test.js': "test('passes', () => {});",
      'two/package.json': JSON.stringify({
        jest: {globalTeardown: '<rootDir>/teardown.js'},
      }),
      'two/teardown.js': teardown('two', 'two failed'),
    });

    const {exitCode, stderr} = runJest(errorDir);

    expect(count(stderr, 'one failed')).toBe(1);
    expect(count(stderr, 'two failed')).toBe(1);
    expect(exitCode).toBe(1);
  });

  test.each([
    [0, 1],
    [5, 5],
  ])(
    'the error of one is printed if the next one calls `process.exit(%i)`',
    (code, expected) => {
      const project = (name: string) => ({
        [`${name}/a.test.js`]: "test('passes', () => {});",
        [`${name}/package.json`]: JSON.stringify({
          jest: {globalTeardown: '<rootDir>/teardown.js'},
        }),
        // The projects can run in any order.
        [`${name}/teardown.js`]: `module.exports = () => {
          if (globalThis.hasThrown) process.exit(${code});
          globalThis.hasThrown = true;
          throw new Error('the first one failed');
        };`,
      });
      writeFiles(errorDir, {
        ...project('one'),
        ...project('two'),
        'package.json': JSON.stringify({
          jest: {projects: ['<rootDir>/one', '<rootDir>/two']},
        }),
      });

      const {exitCode, stderr} = runJest(errorDir);

      expect(count(stderr, 'reason: the first one failed')).toBe(1);
      expect(stderr).toMatch(/(?:one|two)[/\\]teardown\.js:4:/);
      expect(exitCode).toBe(expected);
    },
  );

  test('it can still exit with code 0 if there was no error', () => {
    writeFiles(errorDir, {
      'a.test.js': "test('passes', () => {});",
      'package.json': JSON.stringify({
        jest: {globalTeardown: '<rootDir>/teardown.js'},
      }),
      'teardown.js': 'module.exports = () => { process.exit(0); };',
    });

    expect(runJest(errorDir).exitCode).toBe(0);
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
    ['', []],
    [' after `--bail`', ['--bail']],
  ])('if a reporter throws%s', (_, args) => {
    test('it runs', () => {
      writeReporterThatThrows("new Error('reporter failed')");

      const {exitCode, stderr, stdout} = runJest(errorDir, args);

      expect(stdout).toBe('teardown ran');
      expect(count(stderr, 'reporter failed')).toBe(1);
      expect(stderr).toContain('reporter.js:3:');
      expect(exitCode).toBe(1);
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

    test.each([
      ['a string', "'reporter failed'", 'reporter failed'],
      ['undefined', 'undefined', 'undefined'],
      [
        'a value that cannot be printed',
        'Object.create(null)',
        'Jest: Got an error that cannot be printed',
      ],
    ])('it runs, and %s is reported', (_, value, expected) => {
      writeReporterThatThrows(value);

      const {exitCode, stderr, stdout} = runJest(errorDir, args);

      expect(stdout).toBe('teardown ran');
      expect(count(stderr, expected)).toBe(1);
      expect(exitCode).toBe(1);
    });

    test('the error is printed before it runs, also if it exits', () => {
      writeReporterThatThrows("new Error('reporter failed')");
      writeFiles(errorDir, {
        'teardown.js': `module.exports = () => {
          console.error('teardown started');
          process.exit(0);
        };`,
      });

      const {exitCode, stderr} = runJest(errorDir, args);

      expect(stderr).toMatch(
        /reporter failed\n[\s\S]*reporter\.js:3:[\s\S]*teardown started/,
      );
      expect(exitCode).toBe(1);
    });
  });

  describe('`runCLI` rejects, and `isPrintedError` tells if Jest printed the error', () => {
    const runScript = (moduleName: string) => {
      writeFiles(errorDir, {
        'run.js': `const {isPrintedError, runCLI} = require(${JSON.stringify(
          require.resolve(moduleName),
        )});
        runCLI({}, [__dirname]).catch(error => {
          console.log(error.message + ' ' + isPrintedError(error));
          console.log(String(isPrintedError(new Error('reporter failed'))));
        });`,
      });
      return execa.sync(process.execPath, ['run.js'], {cwd: errorDir});
    };

    test.each(['@jest/core', 'jest'])('with the first error of `%s`', name => {
      writeReporterThatThrows(
        "new Error('reporter failed')",
        'teardown failed',
      );

      const {stderr, stdout} = runScript(name);

      expect(stdout).toBe('teardown ran\nreporter failed true\nfalse');
      expect(count(stderr, 'reporter failed')).toBe(1);
      expect(count(stderr, 'reason: teardown failed')).toBe(1);
    });

    test('without a teardown, Jest does not print it', () => {
      writeReporterThatThrows("new Error('reporter failed')");
      writeFiles(errorDir, {
        'package.json': JSON.stringify({
          jest: {reporters: ['<rootDir>/reporter.js']},
        }),
      });

      const {stderr, stdout} = runScript('@jest/core');

      expect(stdout).toBe('reporter failed false\nfalse');
      expect(stderr).not.toContain('reporter failed');
    });

    test('if only the last teardown throws, Jest does not print it', () => {
      writeReporterThatThrows("new Error('unused')", 'teardown failed');
      writeFiles(errorDir, {'reporter.js': 'module.exports = class {};'});

      const {stderr, stdout} = runScript('@jest/core');

      expect(stdout).toMatch(
        /^teardown ran\nJest: Got error .*reason: teardown failed false\nfalse$/,
      );
      expect(stderr).not.toContain('teardown failed');
    });
  });

  test('it runs in watch mode, and both errors are reported once', async () => {
    writeReporterThatThrows(
      "new Error('reporter failed', {cause: new Error('the cause')})",
      'teardown failed',
    );
    const teardownError = 'reason: teardown failed';

    const testRun = runContinuous(errorDir, ['--watchAll', '--no-watchman']);
    await testRun.waitUntil(({stderr}) => stderr.includes(teardownError));
    // Another run starts only after everything from the first one is printed.
    writeFiles(errorDir, {'a.test.js': "test('passes', () => {});"});
    await testRun.waitUntil(({stderr}) => count(stderr, teardownError) > 1);
    const {stderr, stdout} = testRun.getCurrentOutput();
    await testRun.end();

    expect(stdout).toContain('teardown ran');
    const [firstRun, secondRun] = stderr.split(teardownError);
    for (const output of [firstRun, secondRun]) {
      // In the message, and in the code frames of the error and its cause.
      expect(count(output, 'reporter failed')).toBe(3);
      expect(output).toMatch(/> 3 \| +throw new Error\('reporter failed'/);
      expect(output).toMatch(/Cause:\n\s+the cause/);
    }
  });

  test('in watch mode, the same error of a later run is printed too', async () => {
    writeReporterThatThrows("'same failure'");
    writeFiles(errorDir, {
      'package.json': JSON.stringify({
        jest: {
          globalTeardown: '<rootDir>/teardown.js',
          reporters: ['<rootDir>/reporter.js'],
          testResultsProcessor: '<rootDir>/processor.js',
        },
      }),
      'processor.js': "module.exports = () => { throw 'same failure'; };",
      'reporter.js': `module.exports = class {
        onRunComplete() {
          if (!globalThis.hasThrown) {
            globalThis.hasThrown = true;
            throw 'same failure';
          }
        }
      };`,
    });

    const testRun = runContinuous(errorDir, ['--watchAll', '--no-watchman']);
    await testRun.waitUntil(({stdout}) => stdout.includes('teardown ran'));
    writeFiles(errorDir, {'a.test.js': "test('passes', () => {});"});
    await testRun.waitUntil(({stderr}) => count(stderr, 'same failure') > 1);
    await testRun.end();
  });
});
