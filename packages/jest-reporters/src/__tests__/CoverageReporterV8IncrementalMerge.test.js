/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// Regression tests for https://github.com/jestjs/jest/issues/14287: the
// reporter must merge V8 coverage incrementally so the main process does not
// retain every test file's raw V8 coverage output until the end of the run.

jest.mock('@bcoe/v8-coverage', () => {
  const actual = jest.requireActual('@bcoe/v8-coverage');
  return {
    ...actual,
    mergeProcessCovs: jest.fn((...args) => actual.mergeProcessCovs(...args)),
  };
});

jest.mock('v8-to-istanbul', () =>
  jest.fn(() => ({
    applyCoverage: jest.fn(),
    load: jest.fn().mockResolvedValue(undefined),
    toIstanbul: jest.fn(() => ({})),
  })),
);

jest.mock('istanbul-lib-coverage', () => {
  const actual = jest.requireActual('istanbul-lib-coverage');
  return {
    ...actual,
    createCoverageMap: jest.fn(() => ({merge: jest.fn()})),
  };
});

jest.mock('istanbul-lib-report', () => ({
  ...jest.requireActual('istanbul-lib-report'),
  createContext: jest.fn(() => ({})),
}));

const {mergeProcessCovs} = require('@bcoe/v8-coverage');
const {mergeProcessCovs: realMergeProcessCovs} =
  jest.requireActual('@bcoe/v8-coverage');
const v8toIstanbul = require('v8-to-istanbul');
const fs = require('fs');
const os = require('os');
const path = require('path');

let CoverageReporter;
let sourceMapPath;

beforeEach(() => {
  jest.clearAllMocks();
  CoverageReporter = require('../CoverageReporter').default;

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jest-v8cov-'));
  sourceMapPath = path.join(dir, 'transform.map');
  fs.writeFileSync(
    sourceMapPath,
    JSON.stringify({
      mappings: '',
      names: [],
      sources: ['input.js'],
      version: 3,
    }),
  );
});

function makeV8CoverageResult(url, seed) {
  return [
    {
      codeTransformResult: {
        code: 'transformed',
        originalCode: 'original',
        sourceMapPath,
      },
      result: {
        functions: [
          {
            functionName: '',
            isBlockCoverage: true,
            // Overlapping ranges so merging actually combines the chunks.
            ranges: [
              {count: seed % 3, endOffset: 100, startOffset: 0},
              {count: 1 + (seed % 2), endOffset: 50, startOffset: 10},
            ],
          },
        ],
        scriptId: String(seed),
        url,
      },
    },
  ];
}

const TOTAL_RESULTS = 25_000;
const MERGE_THRESHOLD = 10_000; // must match V8_COVERAGE_MERGE_THRESHOLD
const FILE_COUNT = 50;
const MERGE_ROUNDS = Math.floor(TOTAL_RESULTS / MERGE_THRESHOLD);

function makeChunks() {
  const chunks = [];
  for (let i = 0; i < TOTAL_RESULTS; i++) {
    chunks.push(makeV8CoverageResult(`/src/file-${i % FILE_COUNT}.js`, i));
  }
  return chunks;
}

function feedResults(reporter, chunks) {
  for (const chunk of chunks) {
    reporter.onTestResult({}, {v8Coverage: chunk});
  }
}

test('merges V8 coverage incrementally once pending results cross the threshold', () => {
  const reporter = new CoverageReporter({coverageProvider: 'v8'}, {});

  feedResults(reporter, makeChunks());

  // Merges happened during the run, not only at the end of it. Each round
  // merges once per grouped script.
  expect(mergeProcessCovs).toHaveBeenCalledTimes(MERGE_ROUNDS * FILE_COUNT);

  // The pending queue stays bounded instead of holding every raw chunk.
  const remaining = TOTAL_RESULTS % MERGE_THRESHOLD;
  expect(reporter._v8CoverageResults).toHaveLength(remaining);
  expect(reporter._v8UnmergedScriptCoverageCount).toBe(remaining);
  expect(reporter._v8MergedScripts).toHaveLength(FILE_COUNT);
  for (const script of reporter._v8MergedScripts) {
    expect(script.coverages).toHaveLength(1);
  }
});

test('incremental merging produces the same result as a single end-of-run merge', async () => {
  const reporter = new CoverageReporter({coverageProvider: 'v8'}, {});
  const chunks = makeChunks();
  // `mergeProcessCovs` may mutate its inputs, so keep a pristine copy.
  const pristine = structuredClone(chunks);

  feedResults(reporter, chunks);
  await reporter._getCoverageResult();

  // One converter per grouped script, in first-seen url order. The coverage
  // applied to each must equal merging that file's chunks in one go.
  const applied = v8toIstanbul.mock.results.map(
    ({value}) => value.applyCoverage.mock.calls[0][0],
  );
  expect(applied).toHaveLength(FILE_COUNT);

  for (let file = 0; file < FILE_COUNT; file++) {
    const url = `/src/file-${file}.js`;
    const expected = realMergeProcessCovs(
      pristine
        .flat()
        .filter(({result}) => result.url === url)
        .map(({result}) => ({result: [result]})),
    );
    expect(applied[file]).toEqual(expected.result[0].functions);
  }
});
