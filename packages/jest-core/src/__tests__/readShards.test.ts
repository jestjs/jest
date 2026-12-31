/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {tmpdir} from 'node:os';
import * as path from 'node:path';
import {stripVTControlCharacters} from 'node:util';
import {gunzipSync, gzipSync} from 'node:zlib';
import * as fs from 'graceful-fs';
import {TestPathPatterns} from '@jest/pattern';
import {
  type TestContext,
  type TestResult,
  createEmptyTestResult,
} from '@jest/test-result';
import {makeGlobalConfig, makeProjectConfig} from '@jest/test-utils';
import type {Config} from '@jest/types';
import {escapePathForRegex} from 'jest-regex-util';
import ShardWriter from '../ShardWriter';
import readShards from '../readShards';

let directory: string;
let contexts: Array<TestContext>;

beforeEach(() => {
  directory = fs.mkdtempSync(path.join(tmpdir(), 'jest-read-shards-'));
  contexts = [{config: makeProjectConfig({rootDir: directory})} as TestContext];
});

afterEach(() => {
  fs.rmSync(directory, {force: true, recursive: true});
});

const getConfig = (
  options: Partial<Config.GlobalConfig> = {},
): Config.GlobalConfig => ({
  ...makeGlobalConfig({coverageThreshold: undefined, rootDir: directory}),
  shardDirectory: directory,
  ...options,
});

const shardFile = (shardIndex: number, shardCount: number) =>
  path.join(directory, `shard-${shardIndex}-${shardCount}.jsonl.gz`);

const saveShard = async (
  shardIndex: number,
  shardCount: number,
  options: Partial<Config.GlobalConfig> = {},
  {
    allTests = [],
    changedFiles,
    openHandles,
    removedSnapshotFiles = [],
    shardTests = [...allTests]
      .sort()
      .filter((_, index) => index % shardCount === shardIndex - 1),
    sourcesRelatedToTestsInChangedFiles,
    testResult,
  }: {
    allTests?: Array<string>;
    changedFiles?: Set<string>;
    openHandles?: Array<Error>;
    removedSnapshotFiles?: Array<string>;
    shardTests?: Array<string>;
    sourcesRelatedToTestsInChangedFiles?: Set<string>;
    testResult?: TestResult;
  } = {},
) => {
  const writer = new ShardWriter(
    getConfig({
      saveShard: 'all',
      shard: {shardCount, shardIndex},
      ...options,
    }),
    contexts,
  );
  const getTests = (paths: Array<string>) =>
    paths.map(testPath => ({context: contexts[0], path: testPath}));
  writer.setTestList(getTests(allTests));
  writer.setShardTests(getTests(shardTests));
  writer.open([], {changedFiles, sourcesRelatedToTestsInChangedFiles});
  writer.saveRemovedSnapshotFiles(contexts[0], removedSnapshotFiles);
  if (testResult) {
    writer.onTestFileResult(
      {context: contexts[0], path: testResult.testFilePath},
      testResult,
    );
  }
  writer.end({bailed: false, duration: 1});
  await writer.commit(openHandles);
  return shardFile(shardIndex, shardCount);
};

const expectError = async (
  message: string,
  options?: Partial<Config.GlobalConfig>,
) => {
  const error = await readShards(getConfig(options), contexts).catch(
    (error_: unknown) => error_,
  );
  expect(stripVTControlCharacters((error as Error).message)).toContain(message);
};

test('fails without shards, and names missing, duplicated and mixed ones', async () => {
  await expectError(`No shards found in ${directory}`);

  const file = await saveShard(2, 3);
  await expectError(`Missing shards 1/3, 3/3 in ${directory}`);

  const copy = path.join(directory, 'copy.jsonl.gz');
  fs.copyFileSync(file, copy);
  await expectError(
    `The same shard was found more than once:\n  2/3: ${copy}\n  2/3: ${file}`,
  );
  fs.rmSync(copy);

  const other = await saveShard(1, 2);
  await expectError(
    `with different shard counts:\n  1/2: ${other}\n  2/3: ${file}`,
  );
});

test('finds shards in subdirectories', async () => {
  const moveTo = (file: string, ...subdirectory: Array<string>) => {
    const target = path.join(directory, ...subdirectory, path.basename(file));
    fs.mkdirSync(path.dirname(target), {recursive: true});
    fs.renameSync(file, target);
    return target;
  };

  const first = moveTo(await saveShard(1, 2), 'artifact-1');
  await expectError(`Missing shard 2/2 in ${directory}`);

  moveTo(await saveShard(2, 2), 'artifact-2', 'jest-shards');
  await expect(readShards(getConfig(), contexts)).resolves.toMatchObject({
    hasResults: true,
  });

  const duplicate = await saveShard(1, 2);
  await expectError(
    `The same shard was found more than once:\n  1/2: ${first}\n  1/2: ${duplicate}`,
  );
});

test('finds a shard in a directory with the same name', async () => {
  const file = await saveShard(1, 1);
  const content = fs.readFileSync(file);
  fs.rmSync(file);
  fs.mkdirSync(file);
  fs.writeFileSync(path.join(file, path.basename(file)), content);

  await expect(readShards(getConfig(), contexts)).resolves.toMatchObject({
    shardCount: 1,
  });
});

test('fails for a shard from another Jest version', async () => {
  const file = await saveShard(1, 1);
  const [header, ...records] = gunzipSync(fs.readFileSync(file))
    .toString()
    .split('\n');
  const otherHeader = {...JSON.parse(header), jestVersion: '1.2.3'};
  fs.writeFileSync(
    file,
    gzipSync([JSON.stringify(otherHeader), ...records].join('\n')),
  );

  await expectError('was saved by Jest 1.2.3');
});

test('names files that are damaged, incomplete or not a shard', async () => {
  const file = await saveShard(1, 1);
  const content = gunzipSync(fs.readFileSync(file)).toString();

  fs.writeFileSync(file, gzipSync(content.slice(0, content.lastIndexOf('{'))));
  await expectError(`${file} is incomplete.`);

  fs.writeFileSync(file, gzipSync(content).subarray(0, -20));
  await expectError(`${file} is damaged.`);

  for (const damaged of ['null\n', '{"type":\n']) {
    fs.writeFileSync(file, gzipSync(damaged));
    await expectError(`${file} is damaged.`);
  }

  fs.writeFileSync(file, gzipSync('{}\n'));
  await expectError(`${file} is not a file saved by \`--saveShard\`.`);
});

test('gives the reason if a file cannot be read', async () => {
  const file = shardFile(1, 1);
  fs.symlinkSync(path.join(directory, 'missing'), file, 'junction');

  await expectError(`${file} could not be read: ENOENT`);
});

test('fails if only some shards saved a part', async () => {
  await saveShard(1, 2, {collectCoverage: true});

  await saveShard(2, 2);
  await expectError('Coverage is missing from shard 2/2');

  await saveShard(2, 2, {collectCoverage: true, saveShard: 'coverage'});
  await expectError('Test results are missing from shard 2/2');
});

test('fails if a threshold cannot be checked, unless coverage is off', async () => {
  await saveShard(1, 1);
  const coverageThreshold = {global: {lines: 90}};
  const config = getConfig({collectCoverage: true, coverageThreshold});

  await expect(readShards(config, contexts)).rejects.toThrow(
    '`coverageThreshold` cannot be checked',
  );
  await expect(
    readShards({...config, collectCoverage: false}, contexts),
  ).resolves.toBeDefined();
  await expect(
    readShards({...config, coverageThreshold: undefined}, contexts),
  ).resolves.toBeDefined();
});

test('fails if the coverage settings differ', async () => {
  await saveShard(1, 2, {collectCoverage: true, coverageProvider: 'babel'});
  await saveShard(2, 2, {collectCoverage: true, coverageProvider: 'v8'});

  await expectError(
    'Shards 1/2 and 2/2 ran with a different `coverageProvider`.',
  );
});

test('fails for a shard from another kind of system', async () => {
  const rootDir = process.platform === 'win32' ? '/repo' : 'C:\\repo';
  const file = await saveShard(1, 1, {rootDir});

  await expectError(`${file} was saved in ${rootDir}, but this run is in`);
});

describe('`coverageThreshold` of the shards', () => {
  const getThreshold = (lines: number) => ({
    [path.join(directory, 'src')]: {lines},
    global: {lines},
  });
  const saveBoth = async (first: number, second: number) => {
    for (const [index, lines] of [first, second].entries()) {
      await saveShard(index + 1, 2, {
        collectCoverage: true,
        coverageThreshold: getThreshold(lines),
      });
    }
  };
  const getMergedThreshold = async (options?: Partial<Config.GlobalConfig>) => {
    const {globalConfig} = await readShards(getConfig(options), contexts);
    return globalConfig.coverageThreshold;
  };

  test('is used if the merge has none', async () => {
    await saveBoth(80, 80);

    expect(await getMergedThreshold()).toEqual(getThreshold(80));
    expect(
      await getMergedThreshold({coverageThreshold: getThreshold(90)}),
    ).toEqual(getThreshold(90));
  });

  test('has to be the same, unless the merge has one', async () => {
    await saveBoth(80, 90);

    await expectError('ran with a different `coverageThreshold`');
    expect(
      await getMergedThreshold({coverageThreshold: getThreshold(70)}),
    ).toEqual(getThreshold(70));
  });

  test('is remapped to another checkout directory', async () => {
    await saveShard(1, 1, {
      collectCoverage: true,
      coverageThreshold: {
        [path.join(directory, 'saved', 'src')]: {lines: 80},
        './lib': {lines: 70},
        global: {lines: 60},
      },
      rootDir: path.join(directory, 'saved'),
    });
    const rootDir = path.join(directory, 'current');

    expect(await getMergedThreshold({rootDir})).toEqual({
      [path.join(rootDir, 'src')]: {lines: 80},
      './lib': {lines: 70},
      global: {lines: 60},
    });
  });
});

test('fails if the shards were split from different lists of tests', async () => {
  const getTests = (rootDir: string, ...names: Array<string>) => ({
    allTests: names.map(name => path.join(rootDir, name)),
  });
  const otherRoot = path.join(directory, 'other');
  await saveShard(1, 2, {}, getTests(directory, 'a.js', 'b.js'));

  await saveShard(2, 2, {}, getTests(directory, 'a.js'));
  await expectError(
    'Shards 1/2 and 2/2 were split from different lists of tests',
  );

  contexts = [{config: makeProjectConfig({rootDir: otherRoot})} as TestContext];
  await saveShard(
    2,
    2,
    {rootDir: otherRoot},
    getTests(otherRoot, 'b.js', 'a.js'),
  );
  contexts = [{config: makeProjectConfig({rootDir: directory})} as TestContext];
  await expect(readShards(getConfig(), contexts)).resolves.toBeDefined();
});

test('fails if a test is in no shard or in several', async () => {
  const [test1, test2, test3] = ['a.js', 'b.js', 'c.js'].map(name =>
    path.join(directory, name),
  );
  const allTests = [test1, test2, test3];
  await saveShard(1, 2, {}, {allTests, shardTests: [test1]});

  await saveShard(2, 2, {}, {allTests, shardTests: [test2]});
  await expectError('Some tests are in none of the shards');

  await saveShard(2, 2, {}, {allTests, shardTests: [test1, test2, test3]});
  await expectError('a.js is in shards 1/2 and 2/2');

  await saveShard(2, 2, {}, {allTests, shardTests: [test3, test2]});
  await expect(readShards(getConfig(), contexts)).resolves.toBeDefined();
});

test('accepts a test that is in the list twice', async () => {
  const [test1, test2] = ['a.js', 'b.js'].map(name =>
    path.join(directory, name),
  );
  const allTests = [test1, test2, test1];
  await saveShard(1, 2, {}, {allTests, shardTests: [test1, test2]});
  await saveShard(2, 2, {}, {allTests, shardTests: [test1]});

  await expect(readShards(getConfig(), contexts)).resolves.toBeDefined();
});

describe('test selection of the shards', () => {
  test.each([
    ['onlyFailures', {onlyFailures: true}],
    ['testNamePattern', {testNamePattern: 'fast'}],
  ])('has to have the same `%s`', async (setting, options) => {
    await saveShard(1, 2, options);
    await saveShard(2, 2);

    await expectError(`Shards 1/2 and 2/2 ran with a different \`${setting}\``);
  });

  test('replaces filters that only the merge has', async () => {
    await saveShard(1, 1, {
      changedSince: undefined,
      testNamePattern: undefined,
    });

    const {globalConfig} = await readShards(
      getConfig({changedSince: 'main', testNamePattern: 'fast'}),
      contexts,
    );

    expect(globalConfig.changedSince).toBeUndefined();
    expect(globalConfig.testNamePattern).toBeUndefined();
  });

  test('is used for the merge, with paths of its checkout', async () => {
    const savedRoot = path.join(directory, 'saved');
    const currentRoot = path.join(directory, 'current');
    contexts = [
      {config: makeProjectConfig({rootDir: savedRoot})} as TestContext,
    ];
    await saveShard(1, 1, {
      findRelatedTests: true,
      nonFlagArgs: [path.join(savedRoot, 'a.js')],
      rootDir: savedRoot,
      testPathPatterns: new TestPathPatterns([path.join(savedRoot, 'a.js')]),
    });
    contexts = [
      {config: makeProjectConfig({rootDir: currentRoot})} as TestContext,
    ];

    const {globalConfig} = await readShards(
      getConfig({rootDir: currentRoot}),
      contexts,
    );

    const expectedPath = path.join(currentRoot, 'a.js');
    expect(globalConfig.findRelatedTests).toBe(true);
    expect(globalConfig.nonFlagArgs).toEqual([expectedPath]);
    expect(globalConfig.testPathPatterns.toPretty()).toBe(expectedPath);
  });
});

describe('`collectCoverageFrom` of the merge', () => {
  const saveWithCoverage = () =>
    saveShard(1, 1, {collectCoverage: true, collectCoverageFrom: ['src/*.js']});

  test('has to be the same as for the shards', async () => {
    await saveWithCoverage();

    await expectError('ran with a different `collectCoverageFrom` than this', {
      collectCoverageFrom: ['lib/*.js'],
    });
  });

  test('can lack the files that `--findRelatedTests` added', async () => {
    const collectCoverageFrom = ['src/*.js', './src/a.js', 'src/b.js'];
    const options = {
      collectCoverage: true,
      collectCoverageFrom,
      nonFlagArgs: ['./src/a.js', path.join(directory, 'src', 'b.js')],
    };
    const config = {collectCoverageFrom: ['src/*.js']};
    if (path.sep === '\\') {
      collectCoverageFrom[2] = String.raw`src\b.js`;
    }

    await saveShard(1, 1, {...options, findRelatedTests: true});
    await expect(
      readShards(getConfig(config), contexts),
    ).resolves.toBeDefined();
    await expectError('ran with a different `collectCoverageFrom` than this', {
      collectCoverageFrom: ['src/b*.js'],
    });

    await saveShard(1, 1, options);
    await expectError(
      'ran with a different `collectCoverageFrom` than this',
      config,
    );
  });

  test('is taken from the shards if it has none', async () => {
    await saveWithCoverage();

    const {globalConfig} = await readShards(
      getConfig({collectCoverageFrom: []}),
      contexts,
    );
    expect(globalConfig.collectCoverageFrom).toEqual(['src/*.js']);
  });
});

describe('project settings that decide which files count for coverage', () => {
  const useProject = (
    rootDir: string,
    options: Partial<Config.ProjectConfig> = {},
  ) => {
    contexts = [
      {config: makeProjectConfig({rootDir, ...options})} as TestContext,
    ];
  };

  test('have to be the same with coverage', async () => {
    useProject(directory, {coveragePathIgnorePatterns: ['/generated/']});
    await saveShard(1, 1, {collectCoverage: true});
    useProject(directory);

    await expectError(
      'Shard 1/1 ran with a different `coveragePathIgnorePatterns` than this run',
    );
  });

  test('can differ without coverage', async () => {
    useProject(directory, {coveragePathIgnorePatterns: ['/generated/']});
    await saveShard(1, 1);
    useProject(directory);

    await expect(readShards(getConfig(), contexts)).resolves.toBeDefined();
  });

  test('can contain another checkout directory', async () => {
    const getOptions = (rootDir: string) => ({
      coveragePathIgnorePatterns: [
        `${escapePathForRegex(rootDir + path.sep)}generated`,
      ],
      setupFiles: [path.join(rootDir, 'setup.js')],
    });
    const savedRoot = path.join(directory, 'saved.1');
    const currentRoot = path.join(directory, 'current.2');
    useProject(savedRoot, getOptions(savedRoot));
    await saveShard(1, 1, {collectCoverage: true, rootDir: savedRoot});
    useProject(currentRoot, getOptions(currentRoot));

    await expect(
      readShards(getConfig({rootDir: currentRoot}), contexts),
    ).resolves.toBeDefined();
  });

  test('ignore setup files outside the checkout', async () => {
    useProject(directory, {setupFiles: [path.resolve('/cache/1/setup.js')]});
    await saveShard(1, 1, {collectCoverage: true});
    useProject(directory, {setupFiles: [path.resolve('/cache/2/setup.js')]});

    await expect(readShards(getConfig(), contexts)).resolves.toBeDefined();
  });
});

describe('changed files that differ', () => {
  const getChangedFiles = (...names: Array<string>) =>
    new Set(names.map(name => path.join(directory, name)));

  test('are merged without coverage', async () => {
    await saveShard(1, 2, {}, {changedFiles: getChangedFiles('a.js')});
    await saveShard(2, 2, {}, {changedFiles: getChangedFiles('a.js', 'b.xml')});

    const {changedFiles} = await readShards(getConfig(), contexts);

    expect(changedFiles).toEqual(getChangedFiles('a.js', 'b.xml'));
  });

  test('fail with coverage, unless they cannot have coverage', async () => {
    contexts = [
      {
        config: makeProjectConfig({
          moduleFileExtensions: ['js', 'json'],
          rootDir: directory,
        }),
      } as TestContext,
    ];
    const options = {collectCoverage: true};
    const output = [
      'a.test.js.snap',
      'junit.xml',
      'output.json',
      'shard-1-2.jsonl.gz.records.tmp',
      path.join('coverage-1', 'index.js'),
      path.join('coverage-2', 'index.js'),
    ];
    await saveShard(
      1,
      2,
      {...options, coverageDirectory: path.join(directory, 'coverage-1')},
      {changedFiles: getChangedFiles('a.js')},
    );
    await saveShard(
      2,
      2,
      {...options, coverageDirectory: path.join(directory, 'coverage-2')},
      {changedFiles: getChangedFiles('a.js', ...output)},
    );
    await expect(readShards(getConfig(), contexts)).resolves.toBeDefined();

    await saveShard(2, 2, options, {changedFiles: getChangedFiles('b.js')});
    await expectError('ran with a different `changedFiles`');
  });

  test('fail with coverage if `forceCoverageMatch` has them', async () => {
    contexts = [
      {
        config: makeProjectConfig({
          forceCoverageMatch: ['**/data.json'],
          rootDir: directory,
        }),
      } as TestContext,
    ];
    const options = {collectCoverage: true};
    await saveShard(1, 2, options, {changedFiles: getChangedFiles('a.js')});
    await saveShard(2, 2, options, {
      changedFiles: getChangedFiles('a.js', 'data.json'),
    });

    await expectError('ran with a different `changedFiles`');
  });

  test('can be in the coverage directory of another checkout', async () => {
    const rootDir = path.join(directory, 'saved');
    const options = {
      collectCoverage: true,
      coverageDirectory: path.join(rootDir, 'coverage'),
      rootDir,
    };
    const useCheckout = (checkout: string) => {
      contexts = [
        {config: makeProjectConfig({rootDir: checkout})} as TestContext,
      ];
    };
    const changedFile = path.join(rootDir, 'a.js');
    useCheckout(rootDir);
    await saveShard(1, 2, options, {changedFiles: new Set([changedFile])});
    await saveShard(2, 2, options, {
      changedFiles: new Set([
        changedFile,
        path.join(rootDir, 'coverage', 'index.js'),
      ]),
    });
    const currentRoot = path.join(directory, 'current');
    useCheckout(currentRoot);

    await expect(
      readShards(getConfig({rootDir: currentRoot}), contexts),
    ).resolves.toBeDefined();
  });
});

describe('from another checkout directory', () => {
  const getStack = (rootDir: string) =>
    `at log (${path.join(rootDir, 'a.js')}:1:2)`;
  const useCheckout = (rootDir: string) => {
    contexts = [{config: makeProjectConfig({rootDir})} as TestContext];
  };
  let currentRoot: string;

  beforeEach(async () => {
    const savedRoot = path.join(directory, 'saved');
    currentRoot = path.join(directory, 'current');

    useCheckout(savedRoot);
    await saveShard(
      1,
      1,
      {rootDir: savedRoot},
      {
        changedFiles: new Set([path.join(savedRoot, 'a.js')]),
        openHandles: [
          Object.assign(new Error('Timeout'), {stack: getStack(savedRoot)}),
        ],
        removedSnapshotFiles: [path.join(savedRoot, 'a.test.js.snap')],
        sourcesRelatedToTestsInChangedFiles: new Set([
          path.join(savedRoot, 'b.js'),
        ]),
        testResult: {
          ...createEmptyTestResult(),
          console: [
            {message: 'hello', origin: getStack(savedRoot), type: 'log'},
          ],
          testFilePath: path.join(savedRoot, 'a.test.js'),
        },
      },
    );
    useCheckout(currentRoot);
  });

  test('remaps the stacks of console output and open handles', async () => {
    const {events, openHandles} = await readShards(
      getConfig({rootDir: currentRoot}),
      contexts,
    );

    expect(events).toMatchObject([
      {result: {console: [{origin: getStack(currentRoot)}]}},
    ]);
    expect(openHandles.map(({stack}) => stack)).toEqual([
      getStack(currentRoot),
    ]);
  });

  test('leaves out console output with `silent`', async () => {
    const {events} = await readShards(
      getConfig({rootDir: currentRoot, silent: true}),
      contexts,
    );

    expect(events).toMatchObject([{result: {console: undefined}}]);
  });

  test('keeps console output of a project that is not silent', async () => {
    contexts = [
      {
        config: {...makeProjectConfig({rootDir: currentRoot}), silent: false},
      } as TestContext,
    ];

    const {events} = await readShards(
      getConfig({rootDir: currentRoot, silent: true}),
      contexts,
    );

    expect(events).toMatchObject([{result: {console: [{message: 'hello'}]}}]);
  });

  test('remaps changed files and removed snapshot files', async () => {
    const merged = await readShards(
      getConfig({rootDir: currentRoot}),
      contexts,
    );

    expect(merged.changedFiles).toEqual(
      new Set([path.join(currentRoot, 'a.js')]),
    );
    expect(merged.sourcesRelatedToTestsInChangedFiles).toEqual(
      new Set([path.join(currentRoot, 'b.js')]),
    );
    expect(merged.removedSnapshotFiles.values().toArray()).toEqual([
      [path.join(currentRoot, 'a.test.js.snap')],
    ]);
  });
});

test('restores the coverage of a test file only for custom reporters', async () => {
  const filePath = path.join(directory, 'a.js');
  const coverage = {
    [filePath]: {
      b: {},
      branchMap: {},
      f: {},
      fnMap: {},
      path: filePath,
      s: {},
      statementMap: {},
    },
  };
  await saveShard(
    1,
    1,
    {collectCoverage: true},
    {testResult: {...createEmptyTestResult(), coverage}},
  );
  const readCoverage = async (reporters?: Config.GlobalConfig['reporters']) => {
    const {events} = await readShards(getConfig({reporters}), contexts);
    return events[0].readCoverage?.();
  };

  expect(await readCoverage([['/reporter.js', {}]])).toEqual({coverage});
  expect(await readCoverage([['default', {}]])).toBeUndefined();
  expect(await readCoverage()).toBeUndefined();
});
