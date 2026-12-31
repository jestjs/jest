/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {tmpdir} from 'node:os';
import * as path from 'node:path';
import * as fs from 'graceful-fs';
import {isJestJasmineRun} from '@jest/test-utils';
import {tryRealpath} from 'jest-util';
import {cleanup, copyDir, run as runCommand, writeFiles} from '../Utils';
import runJest from '../runJest';

const FIXTURE = path.resolve(__dirname, '../merge-shards');
const DIR = path.join(tryRealpath(tmpdir()), 'merge-shards-test');
const NOT_COMPARED = new Set([
  'duration',
  'endTime',
  'hash',
  'startAt',
  'startTime',
  'startedAt',
]);
const DELETED_TEST_SNAPSHOT =
  'packages/plain/__snapshots__/failsDeleted.test.js.snap';
const ONLY_PASSING = '--testPathIgnorePatterns=fails';

beforeEach(() => {
  cleanup(DIR);
  fs.mkdirSync(DIR);
});

afterAll(() => cleanup(DIR));

const createProject = (name = 'project') => {
  const project = path.join(DIR, name);
  fs.mkdirSync(path.dirname(project), {recursive: true});
  copyDir(FIXTURE, project);
  // In the fixture it would be an obsolete snapshot of this repository
  fs.writeFileSync(
    path.join(project, DELETED_TEST_SNAPSHOT),
    '// Jest Snapshot v1, https://jestjs.io/docs/snapshot-testing\n',
  );
  return project;
};

const run = (project: string, args: Array<string>) =>
  runJest(project, ['--ci', ...args], {
    // The copied project has no `node_modules`
    nodePath: path.resolve(__dirname, '../../node_modules'),
    stripAnsi: true,
  });

const saveShard = (project: string, shard: string, args: Array<string> = []) =>
  run(project, [
    ...args,
    `--shard=${shard}`,
    ...(args.some(arg => arg.startsWith('--saveShard')) ? [] : ['--saveShard']),
  ]);

const merge = (project: string, args: Array<string> = []) =>
  run(project, ['--mergeShards', ...args]);

const shardFile = (project: string, name: string) =>
  path.join(project, 'jest-shards', `shard-${name}.jsonl.gz`);

const readJson = (...filePath: Array<string>) =>
  JSON.parse(fs.readFileSync(path.join(...filePath), 'utf8'));

// `hash` is made from the path on the machine that ran the test.
const readCoverage = (project: string) =>
  JSON.parse(
    fs.readFileSync(path.join(project, 'coverage/coverage-final.json'), 'utf8'),
    (key, value) => (key === 'hash' ? undefined : value),
  );

// How Jest itself runs a test file differs between in band and in a worker.
const withoutRunnerFrames = (text: string) =>
  text
    .split('\n')
    .filter(line => !/^\s*at .*jest-runner/.test(line))
    .join('\n');

const readOutput = (project: string) => {
  const {testResults, ...output} = JSON.parse(
    fs.readFileSync(path.join(project, 'output.json'), 'utf8'),
    (key, value) => {
      if (NOT_COMPARED.has(key)) {
        return undefined;
      }
      return typeof value === 'string' ? withoutRunnerFrames(value) : value;
    },
  );

  return {
    ...output,
    testResults: testResults.sort((a: {name: string}, b: {name: string}) =>
      a.name.localeCompare(b.name),
    ),
  };
};

const readAll = (project: string) => ({
  coverage: readCoverage(project),
  output: readOutput(project),
  recorded: readJson(project, 'recorded.json'),
});

const WRITE_OUTPUT = ['--json', '--outputFile=output.json'];

describe('three merged shards report the same as a full run', () => {
  test.each([
    {name: 'babel, in band', provider: 'babel', shardArgs: ['--runInBand']},
    {
      name: 'v8, in workers',
      provider: 'v8',
      shardArgs: ['--maxWorkers=2', '--no-cache'],
    },
  ])('$name', ({provider, shardArgs}) => {
    const project = createProject();
    const coverageArgs = ['--coverage', `--coverageProvider=${provider}`];

    const fullRun = run(project, [
      '--runInBand',
      ...coverageArgs,
      ...WRITE_OUTPUT,
    ]);
    const expected = readAll(project);
    for (const name of ['coverage', 'output.json', 'recorded.json']) {
      cleanup(path.join(project, name));
    }

    for (const shard of ['1/3', '2/3', '3/3']) {
      saveShard(project, shard, [...coverageArgs, ...shardArgs]);
      expect(Object.keys(readCoverage(project)).join('\n')).not.toContain(
        'untested',
      );
    }
    cleanup(path.join(project, 'coverage'));
    cleanup(path.join(project, 'recorded.json'));
    const {exitCode, stderr} = merge(project, WRITE_OUTPUT);

    expect(stderr).toContain(
      'Merged test results and coverage from 3 shards\n',
    );
    expect(exitCode).toBe(fullRun.exitCode);
    expect(readAll(project)).toEqual(expected);

    expect(Object.keys(expected.coverage)).toHaveLength(4);
    expect(Object.keys(expected.recorded.calls)).toHaveLength(9);
    expect(expected.recorded.complete).toContain('filesRemoved: 1');

    const getSummary = (output: string) =>
      /Test Suites:.*\nTests:.*\nSnapshots:.*/.exec(output)?.[0];
    expect(getSummary(stderr)).toBeDefined();
    expect(getSummary(stderr)).toBe(getSummary(fullRun.stderr));
  });
});

test.each(['babel', 'v8'])(
  'merges shards from other checkout directories with %s',
  provider => {
    const args = ['--coverage', `--coverageProvider=${provider}`, '-i'];
    const project = createProject('merge/checkout');
    run(project, [...args, ...WRITE_OUTPUT]);
    const expected = readAll(project);
    cleanup(path.join(project, 'coverage'));

    fs.mkdirSync(path.join(project, 'jest-shards'));
    for (const [shard, parent] of [
      [1, 'nested'],
      [2, 'nested-longer'],
      [3, 'nested'],
    ]) {
      const checkout = createProject(`machine-${shard}/${parent}/checkout`);
      saveShard(checkout, `${shard}/3`, args);
      fs.copyFileSync(
        shardFile(checkout, `${shard}-3`),
        shardFile(project, `${shard}-3`),
      );
      cleanup(checkout);
    }
    merge(project, WRITE_OUTPUT);
    const merged = readAll(project);

    expect(merged.coverage).toEqual(expected.coverage);
    expect(Object.keys(merged.recorded.calls).sort()).toEqual(
      Object.keys(expected.recorded.calls).sort(),
    );
    const getNames = ({output}: typeof merged) =>
      output.testResults.map(({name}: {name: string}) => name);
    expect(getNames(merged)).toEqual(getNames(expected));

    // Stack traces of errors keep the directory of the machine that ran the test
    const withoutCheckout = (value: unknown) =>
      JSON.parse(
        JSON.stringify(value).replaceAll(
          /(?:machine-\d[/\\]+nested(?:-longer)?|merge)[/\\]+checkout/g,
          'checkout',
        ),
      );
    expect(withoutCheckout(merged)).toEqual(withoutCheckout(expected));
    expect(JSON.stringify(merged.output)).toMatch(/machine-\d/);
  },
);

test('collects coverage from the files that the shards selected', () => {
  const project = createProject();
  const packageJson = readJson(project, 'package.json');
  delete packageJson.jest.collectCoverageFrom;
  fs.writeFileSync(
    path.join(project, 'package.json'),
    JSON.stringify(packageJson),
  );
  const args = [
    '--coverage',
    '--findRelatedTests',
    'packages/plain/math.js',
    'packages/plain/untested.js',
    ONLY_PASSING,
  ];
  run(project, args);
  const expected = readCoverage(project);

  saveShard(project, '1/2', args);
  saveShard(project, '2/2', args);
  const {exitCode} = merge(project, [ONLY_PASSING]);

  expect(exitCode).toBe(0);
  expect(readCoverage(project)).toEqual(expected);
  expect(Object.keys(expected).sort()).toEqual([
    path.join(project, 'packages/plain/math.js'),
    path.join(project, 'packages/plain/untested.js'),
  ]);
});

describe('coverageThreshold', () => {
  const threshold = (statements: number) =>
    `--coverageThreshold=${JSON.stringify({global: {statements}})}`;

  test('is checked for the total of saved shards', () => {
    const project = createProject();
    const args = [
      '--coverage',
      '--coverageProvider=babel',
      ONLY_PASSING,
      threshold(50),
    ];

    for (const shard of ['1/3', '2/3', '3/3']) {
      const {exitCode, stderr} = saveShard(project, shard, args);
      expect(stderr).not.toContain('threshold');
      expect(exitCode).toBe(0);
    }

    const passing = merge(project, [ONLY_PASSING]);
    expect(passing.stderr).not.toContain('threshold');
    expect(passing.exitCode).toBe(0);

    const failing = merge(project, [ONLY_PASSING, threshold(90)]);
    expect(failing.stderr).toMatch(
      /Coverage for statements \(\d+\.\d+%\) does not meet "global" threshold \(90%\)/,
    );
    expect(failing.stderr).not.toContain('--mergeShards');
    expect(failing.exitCode).toBe(1);

    cleanup(path.join(project, 'jest-shards'));
    saveShard(project, '1/1', [
      '--coverage',
      '--coverageProvider=babel',
      ONLY_PASSING,
      threshold(90),
    ]);
    const failingFromShard = merge(project, [ONLY_PASSING]);
    expect(failingFromShard.stderr).toContain(
      'does not meet "global" threshold (90%)',
    );
    expect(failingFromShard.exitCode).toBe(1);
  });

  test.each([[[]], [['--saveShard=results']]])(
    'is checked for a shard without saved coverage, and points to merging',
    args => {
      const {exitCode, stderr} = run(createProject(), [
        '--shard=1/3',
        '--coverage',
        '--coverageProvider=babel',
        ONLY_PASSING,
        threshold(65),
        ...args,
      ]);

      expect(stderr).toContain('does not meet "global" threshold (65%)');
      expect(stderr).toContain('Only the coverage of shard 1/3 was checked.');
      expect(stderr).toContain('jest --mergeShards');
      expect(exitCode).toBe(1);
    },
  );

  test('does not point to merging for a single shard', () => {
    const {exitCode, stderr} = run(createProject(), [
      '--shard=1/1',
      '--coverage',
      '--coverageProvider=babel',
      ONLY_PASSING,
      threshold(90),
    ]);

    expect(stderr).toContain('does not meet "global" threshold (90%)');
    expect(stderr).not.toContain('--mergeShards');
    expect(exitCode).toBe(1);
  });
});

test('merges only coverage', () => {
  const project = createProject();
  run(project, ['--coverage']);
  const expected = readCoverage(project);

  for (const shard of ['1/2', '2/2']) {
    saveShard(project, shard, ['--coverage', '--saveShard=coverage']);
  }
  cleanup(path.join(project, 'recorded.json'));
  const {exitCode, stderr, stdout} = merge(project);

  expect(stdout).toContain('Merged coverage from 2 shards\n');
  expect(stdout).toContain('% Stmts');
  expect(stderr).not.toContain('Tests:');
  expect(exitCode).toBe(0);
  expect(readCoverage(project)).toEqual(expected);
  expect(fs.existsSync(path.join(project, 'recorded.json'))).toBe(false);
});

test('merges only test results', () => {
  const project = createProject();
  run(project, ['--runInBand']);
  const expected = readJson(project, 'recorded.json');

  for (const shard of ['1/2', '2/2']) {
    saveShard(project, shard, [
      '--coverage',
      '--runInBand',
      '--saveShard=results',
    ]);
  }
  cleanup(path.join(project, 'coverage'));
  const threshold = '--coverageThreshold={"global":{"statements":100}}';

  const withCoverage = merge(project, ['--coverage', threshold]);
  expect(withCoverage.stderr).toContain(
    '`coverageThreshold` cannot be checked',
  );
  expect(withCoverage.exitCode).toBe(1);

  const {exitCode, stdout} = merge(project, ['--coverage=false', threshold]);
  expect(stdout).toBe('Merged test results from 2 shards');
  expect(exitCode).toBe(1);
  expect(readJson(project, 'recorded.json')).toEqual(expected);
  expect(fs.existsSync(path.join(project, 'coverage'))).toBe(false);
});

test('merges the projects that --selectProjects chose', () => {
  const project = createProject();
  const args = ['--selectProjects=plain', ONLY_PASSING];
  saveShard(project, '1/2', args);
  saveShard(project, '2/2', args);

  const {exitCode, stderr} = merge(project, ['--selectProjects=plain']);

  expect(stderr).toMatch(/Test Suites: 3 passed, 3 total/);
  expect(exitCode).toBe(0);
});

test('shows the seeds of the shards', () => {
  const project = createProject();
  saveShard(project, '1/2', [ONLY_PASSING, '--seed=1', '--showSeed']);
  saveShard(project, '2/2', [ONLY_PASSING, '--seed=2', '--showSeed']);

  const {stderr} = merge(project);

  expect(stderr).toMatch(/Seed: +1 \(shard 1\/2\), 2 \(shard 2\/2\)\n/);
});

test('shows the snapshot files that the shards removed, and removes none itself', () => {
  const project = createProject();
  const snapshotFile = path.join(project, DELETED_TEST_SNAPSHOT);
  saveShard(project, '1/2', ['--updateSnapshot']);
  saveShard(project, '2/2', ['--updateSnapshot']);
  expect(fs.existsSync(snapshotFile)).toBe(false);
  fs.writeFileSync(snapshotFile, '');

  const {stderr} = merge(project);

  expect(stderr).toMatch(/Snapshots: .*1 file removed/);
  expect(fs.existsSync(snapshotFile)).toBe(true);
});

describe('shards that cannot be merged', () => {
  const expectError = (project: string, message: string) => {
    const {exitCode, stderr} = merge(project);
    expect(stderr).toContain('Cannot merge shards:');
    expect(stderr).toContain(message);
    expect(exitCode).toBe(1);
  };

  const saveBoth = () => {
    const project = createProject();
    saveShard(project, '1/2', [ONLY_PASSING]);
    saveShard(project, '2/2', [ONLY_PASSING]);
    return project;
  };

  test('shards of other projects', () => {
    const project = saveBoth();
    const {stderr} = merge(project, ['--selectProjects=plain']);
    expect(stderr).toContain('The projects of shards 1/2, 2/2 differ');
  });

  test('a shard that crashed after an earlier run', () => {
    const project = saveBoth();
    const crash = path.join(project, 'crash.js');
    fs.writeFileSync(
      crash,
      "module.exports = () => { throw new Error('crash'); };",
    );

    const {exitCode} = saveShard(project, '1/2', [
      ONLY_PASSING,
      `--globalTeardown=${crash}`,
    ]);

    expect(exitCode).toBe(1);
    expectError(project, 'Missing shard 1/2 in');
  });
});

test('--bail saves an incomplete shard', () => {
  const project = createProject();
  const args = ['--bail', '--coverage', '--runInBand', 'packages/plain'];
  saveShard(project, '1/1', args);

  const {exitCode, stderr, stdout} = merge(project, ['--bail']);
  expect(stdout).toContain('Merged test results and coverage from 1 shard\n');
  expect(stderr).toMatch(/Test Suites: 1 failed, .*\d of 6 total/);
  expect(exitCode).toBe(1);

  saveShard(project, '1/1', [...args, '--saveShard=coverage']);
  expect(merge(project).stderr).toContain(
    'The coverage of shard 1/1 is incomplete, because `--bail` stopped the run.',
  );
});

describe('in a small project', () => {
  const FAILING = `
    test('fails', () => {
      console.log('x'.repeat(200_000));
      expect(1).toBe(2);
    });
  `;

  const createSmallProject = (
    files: Record<string, string>,
    config: Record<string, unknown> = {},
  ) => {
    const project = path.join(DIR, 'small');
    writeFiles(project, {
      'package.json': JSON.stringify({
        jest: {testEnvironment: 'node', ...config},
      }),
      ...files,
    });
    return project;
  };

  test('shards with another selection of tests cannot be merged', () => {
    const project = createSmallProject(
      Object.fromEntries(
        ['a', 'b', 'c', 'd'].map(name => [
          `${name}.test.js`,
          `test('${name}', () => {});`,
        ]),
      ),
    );
    saveShard(project, '1/2');
    saveShard(project, '2/2', ['a.test', '--passWithNoTests']);

    const {exitCode, stderr} = merge(project);

    expect(stderr).toContain('were split from different lists of tests');
    expect(exitCode).toBe(1);
  });

  test('fails if a custom sequencer leaves out a test', () => {
    const project = createSmallProject(
      {
        'a.test.js': "test('a', () => {});",
        'b.test.js': "test('b', () => {});",
        'c.test.js': "test('c', () => {});",
        'sequencer.js': `
          const {default: Sequencer} = require(${JSON.stringify(
            require.resolve('@jest/test-sequencer'),
          )});
          module.exports = class extends Sequencer {
            shard(tests, {shardIndex}) {
              const name = ['a.test.js', 'b.test.js'][shardIndex - 1];
              return tests.filter(test => test.path.endsWith(name));
            }
          };
        `,
      },
      {testSequencer: './sequencer.js'},
    );
    saveShard(project, '1/2');
    saveShard(project, '2/2');

    const {exitCode, stderr} = merge(project);

    expect(stderr).toContain('Some tests are in none of the shards');
    expect(exitCode).toBe(1);
  });

  test('shows the selection of tests in the summary', () => {
    const project = createSmallProject({
      'a.test.js': "test('fast', () => {}); test('slow', () => {});",
      'b.test.js': "test('fast', () => {});",
      'c.test.js': "test('fast', () => {});",
    });
    const args = ['[ab].test', '-t=fast'];
    const getSelection = ({stderr}: {stderr: string}) =>
      /^Ran all test suites.*$/m.exec(stderr)?.[0];
    const expected = getSelection(run(project, args));

    saveShard(project, '1/2', args);
    saveShard(project, '2/2', args);

    expect(expected).toContain('matching [ab].test with tests matching "fast"');
    expect(getSelection(merge(project))).toBe(expected);
  });

  test('fails if a flag that decides which files count is missing', () => {
    const project = createSmallProject(
      {
        'a.test.js': "test('a', () => { require('./used')(); });",
        'generated.js': 'module.exports = () => 2;',
        'used.js': 'module.exports = () => 1;',
      },
      {collectCoverageFrom: ['*.js']},
    );
    const flag = '--coveragePathIgnorePatterns=generated';
    saveShard(project, '1/1', ['--coverage', flag]);

    const failing = merge(project);
    expect(failing.stderr).toContain(
      'ran with a different `coveragePathIgnorePatterns`',
    );
    expect(failing.exitCode).toBe(1);

    const passing = merge(project, [flag]);
    expect(passing.stdout).not.toContain('generated.js');
    expect(passing.exitCode).toBe(0);
  });

  test('--bail saves the shard when several workers fail at once', () => {
    const project = createSmallProject(
      Object.fromEntries(
        Array.from({length: 8}, (_, index) => [
          `test${index}.test.js`,
          FAILING,
        ]),
      ),
    );

    for (let attempt = 0; attempt < 3; attempt++) {
      cleanup(path.join(project, 'jest-shards'));
      saveShard(project, '1/1', ['--bail', '--maxWorkers=4', '--no-cache']);
      expect(fs.existsSync(shardFile(project, '1-1'))).toBe(true);
    }
    expect(merge(project).stderr).toMatch(/Test Suites: .*failed.* of 8 total/);
  });

  test.each([
    {args: ['--verbose'], files: ['a', 'b']},
    {args: [], files: ['a']},
  ])('prints console output with $args and files $files', ({args, files}) => {
    const project = createSmallProject(
      Object.fromEntries(
        files.map(name => [
          `${name}.test.js`,
          `test('logs', () => console.log('from ${name}'));`,
        ]),
      ),
    );
    const shard = saveShard(project, '1/1');
    // Only a single test file lists its tests, with and without `--saveShard`
    expect(shard.stderr.includes('✓ logs')).toBe(files.length === 1);

    const {exitCode, stderr} = merge(project, args);

    for (const name of files) {
      expect(stderr).toContain(`from ${name}`);
    }
    expect(stderr).toContain('✓ logs');
    expect(exitCode).toBe(0);
  });

  test('--json and testResultsProcessor get the open handles of the shards', () => {
    const project = createSmallProject(
      {
        'a.test.js':
          "test('a', () => { require('http').createServer().listen(0); });",
        'processor.js':
          "module.exports = results => { console.log('handles: ' + results.openHandles.length); return results; };",
      },
      {testResultsProcessor: '<rootDir>/processor.js'},
    );
    saveShard(project, '1/1', ['--detectOpenHandles', '--forceExit']);

    const {stderr, stdout} = merge(project, WRITE_OUTPUT);

    expect(stdout).toContain('handles: 1');
    expect(readJson(project, 'output.json').openHandles).toEqual([
      expect.objectContaining({message: 'TCPSERVERWRAP'}),
    ]);
    expect(stderr).toContain('1 open handle');
  });

  test('a merge runs neither `git` nor the setup of a filter', () => {
    const project = createSmallProject({
      'a.test.js': "test('a', () => {});",
      'filter.js':
        "module.exports = paths => ({filtered: paths.map(test => ({test}))}); module.exports.setup = () => console.log('filter setup');",
    });
    runCommand('git init', project);
    saveShard(project, '1/1');

    const {exitCode, stdout} = merge(project, [
      '--changedSince=no-such-branch',
      '--filter=<rootDir>/filter.js',
    ]);

    expect(stdout).not.toContain('filter setup');
    expect(exitCode).toBe(0);
  });

  test('--bail fails once if the shard cannot be saved', () => {
    // Without cached durations from other tests, the larger file runs first
    const project = createSmallProject({
      'teardown.js': "module.exports = () => console.log('teardown');",
      'unsaved.test.js': `
        test('fails', () => {
          const file = 'jest-shards/shard-1-1.jsonl.gz/file';
          require('fs').mkdirSync(require('path').join(__dirname, file), {recursive: true});
          throw new Error('failed');
        });
      `,
      'x.test.js': "test('x', () => {});",
    });

    const {exitCode, stderr, stdout} = saveShard(project, '1/1', [
      '--bail',
      '--runInBand',
      '--globalTeardown=<rootDir>/teardown.js',
      '--testFailureExitCode=0',
    ]);

    expect(stderr).toContain('Could not save the shard to');
    expect(stderr).not.toContain('x.test.js');
    expect(stdout.match(/teardown/g)).toHaveLength(1);
    expect(exitCode).toBe(1);
  });

  // `jest.retryTimes` only works with `jest-circus`
  const testOnCircus = isJestJasmineRun() ? test.skip : test;

  testOnCircus('keeps the retries of a test', () => {
    const project = createSmallProject({
      'a.test.js': `
        let attempts = 0;
        jest.retryTimes(1, {logErrorsBeforeRetry: true});
        test('passes the second time', () => expect(++attempts).toBe(2));
      `,
    });
    run(project, WRITE_OUTPUT);
    const expected = readOutput(project);

    saveShard(project, '1/1');
    const {exitCode} = merge(project, WRITE_OUTPUT);

    expect(exitCode).toBe(0);
    expect(readOutput(project)).toEqual(expected);
    expect(expected.testResults[0].assertionResults[0]).toMatchObject({
      invocations: 2,
      retryReasons: [expect.stringContaining('Expected: 2')],
    });
  });

  test('fails if a custom reporter returns an error', () => {
    const project = createSmallProject(
      {
        'a.test.js': "test('a', () => {});",
        'reporter.js':
          "module.exports = class { getLastError() { return new Error('from the reporter'); } };",
      },
      {reporters: ['default', '<rootDir>/reporter.js']},
    );
    saveShard(project, '1/1');

    const {exitCode, stderr} = merge(project);

    expect(stderr).toContain('Tests:       1 passed, 1 total');
    expect(exitCode).toBe(1);
  });

  test.each(['babel', 'v8'])(
    'merges %s coverage of a file that two projects compile differently',
    provider => {
      const getProject = (name: string) => ({
        displayName: name,
        rootDir: '<rootDir>',
        testEnvironment: 'node',
        testMatch: [`<rootDir>/${name}.test.js`],
        transform: {'shared\\.js$': `<rootDir>/${name}Transformer.js`},
      });
      const getTransformer = (prefix: string) =>
        `module.exports = {process: code => ({code: ${JSON.stringify(prefix)} + code})};`;
      const project = createSmallProject(
        {
          'one.test.js': "test('one', () => { require('./shared')(true); });",
          'oneTransformer.js': getTransformer('/* one */ '),
          'shared.js': `
            module.exports = value => {
              if (value) {
                return 1;
              }
              return 2;
            };
          `,
          'two.test.js': "test('two', () => { require('./shared')(false); });",
          'twoTransformer.js': getTransformer('/* another length */ '),
        },
        {projects: [getProject('one'), getProject('two')]},
      );
      const args = ['--coverage', `--coverageProvider=${provider}`];
      // The version that is merged first gets the lower ids.
      const readHits = () => {
        const [
          {b, branchMap, f: functions, fnMap, s: statements, statementMap},
        ] = Object.values<any>(readCoverage(project));
        return [
          [statementMap, statements],
          [fnMap, functions],
          [branchMap, b],
        ].map(([locations, hits]) =>
          Object.entries(hits)
            .map(([id, value]) => JSON.stringify([locations[id], value]))
            .sort(),
        );
      };
      run(project, args);
      const expected = readHits();

      saveShard(project, '1/2', args);
      saveShard(project, '2/2', args);
      cleanup(path.join(project, 'coverage'));
      merge(project);

      expect(readHits()).toEqual(expected);
      expect(expected[0].length).toBeGreaterThan(0);
    },
  );

  test('collects coverage from the files that changed', () => {
    const project = createSmallProject({
      '.gitignore': 'coverage\njest-shards',
      'a.js': 'module.exports = () => 1;',
      'a.test.js': "test('a', () => { require('./a')(); });",
      'b.js': 'module.exports = () => 2;',
      'b.test.js': "test('b', () => { require('./b')(); require('./a'); });",
    });
    runCommand('git init', project);
    runCommand('git add .', project);
    runCommand(
      'git -c user.name=jest -c user.email=jest@example.com commit --no-gpg-sign -m first',
      project,
    );
    fs.appendFileSync(path.join(project, 'a.js'), '\n// changed\n');
    const args = ['--coverage', '--changedSince=HEAD'];
    run(project, args);
    const expected = readCoverage(project);

    saveShard(project, '1/2', args);
    saveShard(project, '2/2', args);
    cleanup(path.join(project, 'coverage'));
    const {exitCode} = merge(project);

    expect(exitCode).toBe(0);
    expect(readCoverage(project)).toEqual(expected);
    expect(Object.keys(expected)).toEqual([path.join(project, 'a.js')]);
  });

  test('reads and writes --shardDirectory', () => {
    const project = createSmallProject({
      'a.test.js': "test('a', () => {});",
    });
    saveShard(project, '1/1', ['--shardDirectory=saved']);

    expect(fs.existsSync(path.join(project, 'saved/shard-1-1.jsonl.gz'))).toBe(
      true,
    );
    expect(merge(project, ['--shardDirectory=saved']).exitCode).toBe(0);
  });

  test('uses the exit code of the merge, and prints JSON to stdout', () => {
    const project = createSmallProject({'a.test.js': FAILING});
    saveShard(project, '1/1');

    const {exitCode, stdout} = merge(project, [
      '--json',
      '--testFailureExitCode=7',
    ]);

    expect(exitCode).toBe(7);
    expect(JSON.parse(stdout).numFailedTests).toBe(1);
  });
});

test('a shard without tests is saved only with --passWithNoTests', () => {
  const project = createProject();
  const args = ['positive', '--coverage', ONLY_PASSING];
  saveShard(project, '1/2', args);

  const withoutTests = saveShard(project, '2/2', args);
  expect(withoutTests.stdout + withoutTests.stderr).toContain('No tests found');
  expect(withoutTests.exitCode).toBe(1);
  expect(fs.existsSync(shardFile(project, '2-2'))).toBe(false);

  const passing = saveShard(project, '2/2', [...args, '--passWithNoTests']);
  expect(passing.exitCode).toBe(0);
  const {exitCode, stderr} = merge(project, [ONLY_PASSING]);
  expect(stderr).toContain('Tests:       2 passed, 2 total');
  expect(exitCode).toBe(0);
});

test('--saveShard=coverage needs coverage', () => {
  const {exitCode, stderr} = saveShard(createProject(), '1/2', [
    '--saveShard=coverage',
  ]);

  expect(stderr).toContain('no coverage is collected. Add `--coverage`.');
  expect(exitCode).toBe(1);
});
