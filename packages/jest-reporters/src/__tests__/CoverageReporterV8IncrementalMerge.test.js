/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// Regression tests for https://github.com/jestjs/jest/issues/14287: the
// reporter must not retain every test file's raw V8 coverage output until
// the end of the run. Results are grouped by URL and compiled code as they
// arrive, each distinct `functions` value is kept once with a count, and
// `mergeProcessCovs` runs once per script at the end, since merging in
// stages is not associative and can change branch coverage.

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

function makeResult(url, ranges, transform) {
  return [
    {
      codeTransformResult: transform ?? {
        code: 'transformed',
        originalCode: 'original',
        sourceMapPath,
      },
      result: {
        functions: [{functionName: '', isBlockCoverage: true, ranges}],
        scriptId: '1',
        url,
      },
    },
  ];
}

function feedResults(reporter, chunks) {
  for (const chunk of chunks) {
    reporter.onTestResult({}, {v8Coverage: chunk});
  }
}

function appliedCoverage() {
  return v8toIstanbul.mock.results.map(
    ({value}) => value.applyCoverage.mock.calls[0][0],
  );
}

function singleMerge(chunks, url) {
  return realMergeProcessCovs(
    structuredClone(chunks)
      .flat()
      .filter(({result}) => result.url === url)
      .map(({result}) => ({result: [result]})),
  ).result[0].functions;
}

test('keeps each distinct result once and merges once per script at the end', async () => {
  const reporter = new CoverageReporter({coverageProvider: 'v8'}, {});
  const chunks = [];

  for (let i = 0; i < 25_000; i++) {
    chunks.push(
      makeResult(`/src/file-${i % 50}.js`, [
        {count: i % 3, endOffset: 100, startOffset: 0},
        {count: 1 + (i % 2), endOffset: 50, startOffset: 10},
      ]),
    );
  }

  feedResults(reporter, chunks);

  // Nothing is merged while results arrive.
  expect(mergeProcessCovs).not.toHaveBeenCalled();

  await reporter._getCoverageResult();

  // One merge per grouped script, however many duplicates were seen, and
  // the result equals merging every chunk in one go.
  expect(mergeProcessCovs).toHaveBeenCalledTimes(50);
  const applied = appliedCoverage();
  expect(applied).toHaveLength(50);

  for (let file = 0; file < 50; file++) {
    expect(applied[file]).toEqual(singleMerge(chunks, `/src/file-${file}.js`));
  }
});

test('neighbouring blocks merge exactly as in a single merge', async () => {
  const reporter = new CoverageReporter({coverageProvider: 'v8'}, {});
  const getRanges = (first, second) => [
    {count: 1, endOffset: 90, startOffset: 0},
    {count: first, endOffset: 30, startOffset: 10},
    {count: second, endOffset: 50, startOffset: 30},
  ];
  const chunks = [
    makeResult('/src/file.js', getRanges(1, 0)),
    makeResult('/src/file.js', getRanges(0, 1)),
    makeResult('/src/file.js', getRanges(0, 1)),
  ];

  feedResults(reporter, chunks);
  await reporter._getCoverageResult();

  const applied = appliedCoverage();
  expect(applied).toHaveLength(1);
  expect(applied[0]).toEqual(singleMerge(chunks, '/src/file.js'));
  // A staged merge would produce a fourth range here.
  expect(applied[0][0].ranges).toHaveLength(3);
});

test.each([
  [false, 1],
  [true, 0],
])(
  'preserves block coverage classification when identical results are repeated (%s, %i)',
  async (isBlockCoverage, count) => {
    const reporter = new CoverageReporter({coverageProvider: 'v8'}, {});
    const url = '/src/file.js';
    const chunk = makeResult(url, [{count, endOffset: 100, startOffset: 0}]);
    chunk[0].result.functions[0].isBlockCoverage = isBlockCoverage;
    const chunks = Array.from({length: 5}, () => structuredClone(chunk));

    feedResults(reporter, chunks);
    await reporter._getCoverageResult();

    expect(mergeProcessCovs).toHaveBeenCalledTimes(1);
    expect(appliedCoverage()).toEqual([singleMerge(chunks, url)]);
    expect(appliedCoverage()[0][0].isBlockCoverage).toBe(!isBlockCoverage);
    // Duplicate counts are represented by two weighted copies, not five.
    expect(mergeProcessCovs.mock.calls[0][0]).toHaveLength(2);
  },
);

test('preserves repeated function coverage even when another result has different functions', async () => {
  const reporter = new CoverageReporter({coverageProvider: 'v8'}, {});
  const url = '/src/file.js';
  const repeated = makeResult(url, [
    {count: 1, endOffset: 100, startOffset: 0},
  ]);
  repeated[0].result.functions[0].isBlockCoverage = false;
  const chunks = [
    ...Array.from({length: 5}, () => structuredClone(repeated)),
    makeResult(url, [{count: 1, endOffset: 200, startOffset: 100}]),
  ];

  feedResults(reporter, chunks);
  await reporter._getCoverageResult();

  expect(mergeProcessCovs).toHaveBeenCalledTimes(1);
  expect(appliedCoverage()).toEqual([singleMerge(chunks, url)]);
  expect(appliedCoverage()[0][0].isBlockCoverage).toBe(true);
  expect(mergeProcessCovs.mock.calls[0][0]).toHaveLength(3);
});

test('prefers the transform with a source map for the same compiled code', async () => {
  const withoutMap = {code: 'transformed', originalCode: 'original'};
  const withMap = {
    code: 'transformed',
    originalCode: 'original',
    sourceMapPath,
  };
  const ranges = [{count: 1, endOffset: 100, startOffset: 0}];

  for (const transforms of [
    [withoutMap, withMap],
    [withMap, withoutMap],
  ]) {
    jest.clearAllMocks();
    const reporter = new CoverageReporter({coverageProvider: 'v8'}, {});

    feedResults(
      reporter,
      transforms.map(transform =>
        makeResult('/src/file.js', ranges, transform),
      ),
    );
    await reporter._getCoverageResult();

    // Same URL and compiled code, so one script, converted with the map.
    expect(v8toIstanbul).toHaveBeenCalledTimes(1);
    expect(v8toIstanbul.mock.calls[0][2]).toEqual(
      expect.objectContaining({
        sourceMap: {
          sourcemap: expect.objectContaining({file: '/src/file.js'}),
        },
      }),
    );
  }
});

test('keeps different compiled code for the same URL apart', async () => {
  const reporter = new CoverageReporter({coverageProvider: 'v8'}, {});
  const ranges = [{count: 1, endOffset: 100, startOffset: 0}];

  feedResults(reporter, [
    makeResult('/src/file.js', ranges, {
      code: 'transformed',
      originalCode: 'original',
      sourceMapPath,
    }),
    makeResult('/src/file.js', ranges, {
      code: 'transformed differently',
      originalCode: 'original',
      sourceMapPath,
    }),
  ]);
  await reporter._getCoverageResult();

  expect(mergeProcessCovs).toHaveBeenCalledTimes(2);
  expect(appliedCoverage()).toHaveLength(2);
});
