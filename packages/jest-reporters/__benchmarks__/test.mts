/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Measures what coverage costs in the test process, and in the reporter.
 *
 * With the `babel` provider:
 *  - copy: `copyCoverage` in `jest-runtime` copies the coverage of all modules
 *    that one test file loaded.
 *  - merge: `CoverageMerger` adds the coverage of each test file to the total. A
 *    case merges all test files into an empty total.
 *
 * With the `v8` provider:
 *  - reset: `V8CoverageCollector#snapshotTransforms` in `jest-runtime` keeps the
 *    transformed code on each `jest.resetModules()`. A case resets a test file
 *    that has loaded all modules, and loads a few of them again after each reset.
 *  - filter: `V8CoverageCollector#getResult` picks the modules that one test file
 *    loaded from all scripts that V8 reports, without `collectCoverageFrom`.
 *  - collect: `CoverageReporter#onTestResult` stores the coverage of all test
 *    files in a new reporter.
 *  - convert: `CoverageReporter#getCoverageMap` merges what one reporter stored,
 *    and converts it to Istanbul's format through the source maps.
 *  - save: `CoverageReporter#unstable_getRawCoverage`, serialized as JSON.
 *  - load: parses that and adds it to a new reporter with
 *    `CoverageReporter#unstable_addRawCoverage`.
 *
 * With both providers:
 *  - untested files: `CoverageReporter#getCoverageMap` looks for files without
 *    coverage that match `collectCoverageFrom`. There are none, so it must not
 *    start workers. The `v8` case leaves out the conversion.
 *  - glob threshold, measured with `babel`: `CoverageReporter#onRunComplete`
 *    checks all files against one glob in `coverageThreshold`, and adds up the
 *    total for `global`.
 *
 * The reporter stores equal V8 coverage of a module once, so `collect`,
 * `convert`, `save` and `load` run with coverage that is equal in all test files,
 * and with coverage that differs in each of them. Real runs are between the two.
 *
 * Don't compare the providers with each other. No case includes the counting while
 * the tests run, or getting the results from V8, and only `convert` applies source
 * maps.
 *
 * This loads the measured code from `src` through Babel, and other packages from
 * their build.
 *
 * To start the test, build the repo and run:
 *   node --allow-natives-syntax packages/jest-reporters/__benchmarks__/test.mts
 */

import * as assert from 'node:assert';
import {createRequire} from 'node:module';
import * as os from 'node:os';
import * as path from 'node:path';
import {mock} from 'node:test';
import {compileFunction} from 'node:vm';
import {transformSync} from '@babel/core';
import {Suite} from 'bench-node';
import fs from 'graceful-fs';
import istanbulCoverage, {
  type CoverageMapData,
  type FileCoverageData,
} from 'istanbul-lib-coverage';
import istanbulInstrument from 'istanbul-lib-instrument';
import type {
  AggregatedResult,
  RuntimeTransformResult,
  Test,
  TestContext,
  TestResult,
} from '@jest/test-result';
import {makeGlobalConfig, makeProjectConfig} from '@jest/test-utils';
import type {Config} from '@jest/types';
import {createTableReporter} from '../../../benchmarks/createTableReporter.mts';

const require = createRequire(import.meta.url);
require('@babel/register')({
  cwd: path.resolve(import.meta.dirname, '../../..'),
  extensions: ['.ts', '.js'],
});
const {default: CoverageMerger} =
  require('../src/CoverageMerger') as typeof import('../src/CoverageMerger');
const {default: CoverageReporter} = require('../src/CoverageReporter') as {
  default: typeof import('@jest/reporters').CoverageReporter;
};
const {copyCoverage} =
  require('../../jest-runtime/src/internals/copyCoverage') as typeof import('../../jest-runtime/src/internals/copyCoverage');
const {V8CoverageCollector} =
  require('../../jest-runtime/src/internals/V8CoverageCollector') as typeof import('../../jest-runtime/src/internals/V8CoverageCollector');

const TEST_FILES = 10;
const RESETS = 100;
const MODULES_PER_RESET = 10;

type TestFileCoverage = Record<string, FileCoverageData>;

const getSource = (functionCount: number) =>
  Array.from(
    {length: functionCount},
    (_, i) => `
export function compute${i}(value, options) {
  const doubled = value * 2;
  if (options.negate) {
    return -doubled;
  }
  const label = value > ${i} ? 'large' : 'small';
  return label + doubled;
}
`,
  ).join('');

const getFilename = (moduleIndex: number) =>
  path.resolve(`/root/src/module${moduleIndex}.js`);

const getFunctionCount = (moduleIndex: number) => 5 + (moduleIndex % 11);

function getInitialCoverage(moduleCount: number): TestFileCoverage {
  const instrumenter = istanbulInstrument.createInstrumenter({esModules: true});
  const coverage: TestFileCoverage = {};
  for (let i = 0; i < moduleCount; i++) {
    const filename = getFilename(i);
    instrumenter.instrumentSync(getSource(getFunctionCount(i)), filename);
    coverage[filename] = instrumenter.lastFileCoverage();
  }
  return coverage;
}

function getTestFileCoverage(
  initialCoverage: TestFileCoverage,
  testFile: number,
): TestFileCoverage {
  const coverage = copyCoverage(initialCoverage);
  for (const {b, f, s} of Object.values(coverage)) {
    for (const counts of [s, f, ...Object.values(b)] as Array<
      Record<string, number>
    >) {
      for (const key of Object.keys(counts)) {
        counts[key] = (Number(key) + testFile) % 4;
      }
    }
  }
  return coverage;
}

function mergeWithJest([first, ...rest]: Array<TestFileCoverage>) {
  const coverageMap = istanbulCoverage.createCoverageMap({});
  const merger = new CoverageMerger(coverageMap);
  // The total keeps these objects and replaces their counts, so the next
  // iteration needs new ones.
  const firstCopy: CoverageMapData = {};
  for (const [filename, file] of Object.entries(first)) {
    firstCopy[filename] = {...file};
  }
  merger.merge(firstCopy);
  for (const coverage of rest) {
    merger.merge(coverage);
  }
  return coverageMap.toJSON();
}

function mergeWithIstanbul(testFiles: Array<TestFileCoverage>) {
  const coverageMap = istanbulCoverage.createCoverageMap({});
  for (const coverage of testFiles) {
    coverageMap.merge(copyCoverage(coverage));
  }
  return coverageMap.toJSON();
}

function checkMerge(testFiles: Array<TestFileCoverage>) {
  const fileCoverage = istanbulCoverage.createFileCoverage('/file.js');
  const istanbulMerge = mock.method(
    Object.getPrototypeOf(fileCoverage) as typeof fileCoverage,
    'merge',
  );
  const merged = mergeWithJest(testFiles);
  const mergedAgain = mergeWithJest(testFiles);
  assert.strictEqual(istanbulMerge.mock.callCount(), 0);

  const expected = mergeWithIstanbul(testFiles);
  assert.notStrictEqual(istanbulMerge.mock.callCount(), 0);
  istanbulMerge.mock.restore();

  assert.deepStrictEqual(merged, expected);
  assert.deepStrictEqual(mergedAgain, expected);
}

function transformModules(
  moduleCount: number,
  sourceMapDirectory: string,
): Map<string, RuntimeTransformResult> {
  const transforms = new Map<string, RuntimeTransformResult>();
  for (let i = 0; i < moduleCount; i++) {
    const filename = getFilename(i);
    const originalCode = getSource(getFunctionCount(i));
    const {code, map} = transformSync(originalCode, {
      babelrc: false,
      configFile: false,
      filename,
      plugins: [require.resolve('@babel/plugin-transform-modules-commonjs')],
      sourceMaps: 'both',
    })!;
    const sourceMapPath = path.join(sourceMapDirectory, `module${i}.map`);
    fs.writeFileSync(sourceMapPath, JSON.stringify(map));
    transforms.set(filename, {code: code!, originalCode, sourceMapPath});
  }
  return transforms;
}

const getCallCount = (functionIndex: number, testFile: number) =>
  (functionIndex + testFile) % TEST_FILES;

type ModuleExports = Record<
  string,
  (value: number, options: {negate: boolean}) => unknown
>;

async function runWithCollector(
  transforms: Map<string, RuntimeTransformResult>,
  runModule: (moduleExports: ModuleExports) => void,
) {
  const collector = new V8CoverageCollector(
    {
      collectCoverage: true,
      collectCoverageFrom: [],
      coverageProvider: 'v8',
    },
    makeProjectConfig({rootDir: path.resolve('/root')}),
    {getEntries: () => transforms} as unknown as ConstructorParameters<
      typeof V8CoverageCollector
    >[2],
  );
  await collector.start();
  for (const [filename, {code}] of transforms) {
    const moduleExports: ModuleExports = {};
    compileFunction(code, ['exports'], {filename})(moduleExports);
    runModule(moduleExports);
  }
  return collector;
}

async function runWithV8Coverage(
  transforms: Map<string, RuntimeTransformResult>,
  testFile: number,
): Promise<TestResult> {
  const collector = await runWithCollector(transforms, moduleExports => {
    for (let i = 0; `compute${i}` in moduleExports; i++) {
      for (let call = 0; call < getCallCount(i, testFile); call++) {
        moduleExports[`compute${i}`](call, {negate: call % 2 === 1});
      }
    }
  });
  await collector.stop();
  const v8Coverage = collector.getResult();
  assert.strictEqual(v8Coverage.length, transforms.size);
  // Results from a worker don't share their strings, which the reporter compares.
  return structuredClone({v8Coverage}) as TestResult;
}

function collectV8Coverage(testResults: Array<TestResult>) {
  const reporter = new CoverageReporter(
    makeGlobalConfig({collectCoverage: true, coverageProvider: 'v8'}),
    {} as ConstructorParameters<typeof CoverageReporter>[1],
  );
  for (const testResult of testResults) {
    reporter.onTestResult({} as Test, testResult);
  }
  return reporter;
}

const saveRawCoverage = (reporter: ReturnType<typeof collectV8Coverage>) =>
  Array.from(reporter.unstable_getRawCoverage(), coverage =>
    JSON.stringify(coverage),
  );

function loadRawCoverage(lines: Array<string>) {
  const reporter = collectV8Coverage([]);
  for (const line of lines) {
    reporter.unstable_addRawCoverage(JSON.parse(line));
  }
  return reporter;
}

function countDistinctCoverage(testResults: Array<TestResult>) {
  const distinct = new Set(
    testResults.flatMap(({v8Coverage}) =>
      v8Coverage!.map(
        ({result}) => `${result.url} ${JSON.stringify(result.functions)}`,
      ),
    ),
  );
  return distinct.size;
}

const sum = (counts: Array<number>) =>
  counts.reduce((total, count) => total + count, 0);

async function checkV8Coverage(
  testResults: Array<TestResult>,
  testFiles: Array<number>,
  moduleCount: number,
) {
  const coverageMap = await collectV8Coverage(testResults).getCoverageMap(
    new Set(),
  );
  assert.strictEqual(coverageMap.files().length, moduleCount);
  for (let i = 0; i < moduleCount; i++) {
    const functionCount = getFunctionCount(i);
    const {f, fnMap, s} = coverageMap.fileCoverageFor(getFilename(i));
    const functionHits = Object.keys(fnMap)
      .filter(key => fnMap[key].name.startsWith('compute'))
      .map(key => f[key]);
    // V8 coverage has one statement per line.
    const negatedHits = getSource(functionCount)
      .split('\n')
      .flatMap((line, index) =>
        line.includes('return -doubled') ? [s[index]] : [],
      );
    const callCounts = Array.from({length: functionCount}, (_, functionIndex) =>
      testFiles.map(testFile => getCallCount(functionIndex, testFile)),
    );
    assert.deepStrictEqual(functionHits, callCounts.map(sum));
    assert.deepStrictEqual(
      negatedHits,
      callCounts.map(counts => sum(counts.map(count => Math.floor(count / 2)))),
    );
  }
}

function getSmallModules(moduleCount: number) {
  const code = 'exports.compute0 = value => value * 2;';
  return new Map<string, RuntimeTransformResult>(
    Array.from({length: moduleCount}, (_, i) => [
      getFilename(i),
      {code, originalCode: code, sourceMapPath: null},
    ]),
  );
}

type Collector = Awaited<ReturnType<typeof runWithCollector>>;

function resetModules(collector: Collector) {
  for (let i = 0; i < RESETS; i++) {
    collector.snapshotTransforms();
  }
}

function checkCollector(
  collector: Collector,
  modules: Map<string, RuntimeTransformResult>,
) {
  const results = collector.getResult();
  assert.strictEqual(results.length, modules.size);
  for (const {codeTransformResult, result} of results) {
    assert.strictEqual(codeTransformResult, modules.get(result.url));
    const compute = result.functions.find(
      ({functionName}) => functionName === 'exports.compute0',
    );
    assert.strictEqual(compute?.ranges[0].count, 1);
  }
}

function getHalfCoveredFile(filename: string): FileCoverageData {
  const range = {end: {column: 1, line: 1}, start: {column: 0, line: 1}};
  const getFunction = (name: string) => ({
    decl: range,
    line: 1,
    loc: range,
    name,
  });
  return {
    b: {},
    branchMap: {},
    f: {0: 1, 1: 0},
    fnMap: {0: getFunction('called'), 1: getFunction('uncalled')},
    path: filename,
    s: {},
    statementMap: {},
  };
}

function createReporter(
  testResult: Partial<TestResult>,
  globalConfig: Partial<Config.GlobalConfig>,
) {
  const reporter = new CoverageReporter(
    makeGlobalConfig({
      collectCoverage: true,
      // Without a reporter, Jest prints a summary unless this is set.
      useStderr: true,
      ...globalConfig,
    }),
    {} as ConstructorParameters<typeof CoverageReporter>[1],
  );
  reporter.onTestResult({} as Test, testResult as TestResult);
  return reporter;
}

// The provider stays `babel` for V8 results too. The reporter then looks them up,
// but skips their conversion, which would hide the cost of the lookup.
const createUntestedFilesReporter = (testResult: Partial<TestResult>) =>
  createReporter(testResult, {
    collectCoverageFrom: ['**/*.js'],
    maxWorkers: 4,
  });

const getContexts = (matchFilesWithGlob: () => Set<string>) =>
  new Set([
    {
      config: makeProjectConfig(),
      hasteFS: {matchFilesWithGlob},
    } as unknown as TestContext,
  ]);

async function checkUntestedFiles(
  testResult: Partial<TestResult>,
  filenames: Array<string>,
) {
  const matchFiles = mock.fn(() => new Set(filenames));
  const logError = mock.method(console, 'error');
  const coverageMap = await createUntestedFilesReporter(
    testResult,
  ).getCoverageMap(getContexts(matchFiles));
  logError.mock.restore();
  assert.strictEqual(matchFiles.mock.callCount(), 1);
  // The workers can't load the source, so a file that reaches one logs an error.
  assert.strictEqual(logError.mock.callCount(), 0);
  assert.deepStrictEqual(
    coverageMap.files(),
    Object.keys(testResult.coverage ?? {}),
  );
}

const createThresholdReporter = (
  coverage: TestFileCoverage,
  directory: string,
  functions: number,
) =>
  createReporter(
    {coverage},
    {
      coverageThreshold: {
        global: {},
        [path.join(directory, '*.js')]: {functions},
      },
    },
  );

async function checkThreshold(coverage: TestFileCoverage, directory: string) {
  const passing = createThresholdReporter(coverage, directory, 50);
  await passing.onRunComplete(new Set(), {} as AggregatedResult);
  assert.strictEqual(passing.getLastError(), undefined);

  const failing = createThresholdReporter(coverage, directory, 51);
  mock.method(failing, 'log', () => {});
  await failing.onRunComplete(new Set(), {} as AggregatedResult);
  assert.deepStrictEqual(
    failing.getLastError()?.message.split('\n'),
    Object.keys(coverage).map(
      filename =>
        `Jest: Coverage for functions (50%) does not meet "${filename}" threshold (51%)`,
    ),
  );
}

const suite = new Suite({reporter: createTableReporter('ms')});
const temporaryDirectory = fs.mkdtempSync(
  path.join(os.tmpdir(), 'jest-reporters-benchmark-'),
);

try {
  for (const moduleCount of [50, 500]) {
    const initialCoverage = getInitialCoverage(moduleCount);
    const testFiles = Array.from({length: TEST_FILES}, (_, testFile) =>
      getTestFileCoverage(initialCoverage, testFile),
    );
    assert.deepStrictEqual(copyCoverage(testFiles[0]), testFiles[0]);
    checkMerge(testFiles);

    const transforms = transformModules(moduleCount, temporaryDirectory);
    const differentResults: Array<TestResult> = [];
    for (let testFile = 0; testFile < TEST_FILES; testFile++) {
      differentResults.push(await runWithV8Coverage(transforms, testFile));
    }
    const equalResults = differentResults.map(() =>
      structuredClone(differentResults[0]),
    );
    assert.strictEqual(
      countDistinctCoverage(differentResults),
      TEST_FILES * moduleCount,
    );
    assert.strictEqual(countDistinctCoverage(equalResults), moduleCount);
    await checkV8Coverage(
      differentResults,
      differentResults.keys().toArray(),
      moduleCount,
    );
    await checkV8Coverage(
      equalResults,
      equalResults.map(() => 0),
      moduleCount,
    );

    const size = `${TEST_FILES} test files, ${moduleCount} modules`;
    suite.add(`babel: copy, 1 test file, ${moduleCount} modules`, () => {
      copyCoverage(testFiles[0]);
    });
    suite.add(`babel: merge, ${size}`, () => {
      mergeWithJest(testFiles);
    });
    for (const [coverage, testResults] of [
      ['equal', equalResults],
      ['different', differentResults],
    ] as const) {
      const collected = collectV8Coverage(testResults);
      const saved = saveRawCoverage(collected);
      assert.strictEqual(saved.length, moduleCount);
      const loaded = await loadRawCoverage(saved).getCoverageMap(new Set());
      const expected = await collectV8Coverage(testResults).getCoverageMap(
        new Set(),
      );
      assert.deepStrictEqual(loaded.toJSON(), expected.toJSON());

      suite.add(`v8: save, ${coverage} coverage, ${size}`, () => {
        saveRawCoverage(collected);
      });
      suite.add(`v8: load, ${coverage} coverage, ${size}`, () => {
        loadRawCoverage(saved);
      });
      suite.add(`v8: collect, ${coverage} coverage, ${size}`, () => {
        collectV8Coverage(testResults);
      });
      suite.add(`v8: convert, ${coverage} coverage, ${size}`, async timer => {
        // A reporter converts once and keeps the result.
        const reporter = collectV8Coverage(testResults);
        timer!.start();
        await reporter.getCoverageMap(new Set());
        timer!.end(1);
      });
    }
  }

  // Small modules, because these costs depend only on the number of files.
  for (const moduleCount of [500, 5000]) {
    const modules = getSmallModules(moduleCount);
    const transforms = new Map(modules);
    const collector = await runWithCollector(transforms, ({compute0}) => {
      compute0(1, {negate: false});
    });
    collector.snapshotTransforms();
    const notLoadedAgain = transforms.keys().drop(MODULES_PER_RESET);
    for (const filename of notLoadedAgain) {
      transforms.delete(filename);
    }
    // Only the snapshot still has the other modules when the collector stops.
    await collector.stop();
    resetModules(collector);
    checkCollector(collector, modules);

    const directory = path.join(temporaryDirectory, `${moduleCount}-files`);
    fs.mkdirSync(directory);
    const coverage: TestFileCoverage = {};
    for (let i = 0; i < moduleCount; i++) {
      const filename = path.join(directory, `module${i}.js`);
      fs.writeFileSync(filename, '');
      coverage[filename] = getHalfCoveredFile(filename);
    }
    await checkThreshold(coverage, directory);

    suite.add(
      `v8: reset, ${RESETS} resets, ${MODULES_PER_RESET} of ${moduleCount} modules loaded again`,
      () => {
        resetModules(collector);
      },
    );
    suite.add(`v8: filter, 1 test file, ${moduleCount} modules`, () => {
      collector.getResult();
    });
    for (const [provider, testResult, filenames] of [
      ['babel', {coverage}, Object.keys(coverage)],
      [
        'v8',
        structuredClone({v8Coverage: collector.getResult()}),
        modules.keys().toArray(),
      ],
    ] as const) {
      await checkUntestedFiles(testResult, filenames);
      const contexts = getContexts(() => new Set(filenames));
      suite.add(
        `${provider}: untested files, 0 of ${moduleCount} files`,
        async timer => {
          const reporter = createUntestedFilesReporter(testResult);
          timer!.start();
          await reporter.getCoverageMap(contexts);
          timer!.end(1);
        },
      );
    }
    suite.add(`glob threshold: ${moduleCount} files`, async timer => {
      const reporter = createThresholdReporter(coverage, directory, 50);
      // The reporter keeps the map, so only the check is left to measure.
      await reporter.getCoverageMap(new Set());
      timer!.start();
      await reporter.onRunComplete(new Set(), {} as AggregatedResult);
      timer!.end(1);
    });
  }

  await suite.run();
} finally {
  fs.rmSync(temporaryDirectory, {force: true, recursive: true});
}
