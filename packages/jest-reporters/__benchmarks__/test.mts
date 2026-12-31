/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Measures what coverage costs after the tests of a file have run.
 *
 * With the `babel` provider:
 *  - copy: `copyCoverage` in `jest-runtime` copies the coverage of all modules
 *    that one test file loaded.
 *  - merge: `CoverageMerger` adds the coverage of each test file to the total. A
 *    case merges all test files into an empty total.
 *
 * With the `v8` provider:
 *  - collect: `CoverageReporter#onTestResult` stores the coverage of all test
 *    files in a new reporter.
 *  - convert: `CoverageReporter#getCoverageMap` merges what one reporter stored,
 *    and converts it to Istanbul's format through the source maps.
 *  - save: `--saveShard` serializes what one reporter stored.
 *  - load: `--mergeShards` parses that and adds it to a new reporter.
 *
 * The reporter stores equal V8 coverage of a module once, so the `v8` cases run
 * with coverage that is equal in all test files, and with coverage that differs in
 * each of them. Real runs are between the two.
 *
 * Don't compare the providers with each other. Only the `babel` cases include the
 * work in the test process, and only the `v8` cases apply source maps.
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
import {fileURLToPath} from 'node:url';
import {compileFunction} from 'node:vm';
import {transformSync} from '@babel/core';
import {Suite} from 'bench-node';
import {CoverageInstrumenter} from 'collect-v8-coverage';
import fs from 'graceful-fs';
import istanbulCoverage, {
  type CoverageMapData,
  type FileCoverageData,
} from 'istanbul-lib-coverage';
import istanbulInstrument from 'istanbul-lib-instrument';
import type {
  RuntimeTransformResult,
  Test,
  TestResult,
  V8CoverageResult,
} from '@jest/test-result';
import {makeGlobalConfig} from '@jest/test-utils';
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

const TEST_FILES = 10;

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

async function runWithV8Coverage(
  transforms: Map<string, RuntimeTransformResult>,
  testFile: number,
): Promise<TestResult> {
  const instrumenter = new CoverageInstrumenter();
  await instrumenter.startInstrumenting();
  for (const [filename, {code}] of transforms) {
    const moduleExports: Record<
      string,
      (value: number, options: {negate: boolean}) => unknown
    > = {};
    compileFunction(code, ['exports'], {filename})(moduleExports);
    for (let i = 0; `compute${i}` in moduleExports; i++) {
      for (let call = 0; call < getCallCount(i, testFile); call++) {
        moduleExports[`compute${i}`](call, {negate: call % 2 === 1});
      }
    }
  }
  const results = await instrumenter.stopInstrumenting();
  const v8Coverage: V8CoverageResult = results
    .filter(({url}) => url.startsWith('file://'))
    .map(result => ({...result, url: fileURLToPath(result.url)}))
    .filter(({url}) => transforms.has(url))
    .map(result => ({
      codeTransformResult: transforms.get(result.url),
      result,
    }));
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
  Array.from(reporter.getRawCoverage(), coverage => JSON.stringify(coverage));

function loadRawCoverage(lines: Array<string>) {
  const reporter = collectV8Coverage([]);
  for (const line of lines) {
    reporter.addRawCoverage(JSON.parse(line));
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

  await suite.run();
} finally {
  fs.rmSync(temporaryDirectory, {force: true, recursive: true});
}
