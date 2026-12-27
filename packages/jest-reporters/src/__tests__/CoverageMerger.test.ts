/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {runInNewContext} from 'node:vm';
/* eslint-disable import-x/default */
import istanbulCoverage, {
  type CoverageMapData,
  type FileCoverageData,
} from 'istanbul-lib-coverage';
/* eslint-enable import-x/default */
import {createInstrumenter} from 'istanbul-lib-instrument';
import CoverageMerger from '../CoverageMerger';

const {createCoverageMap} = istanbulCoverage;
const {FileCoverage} = istanbulCoverage.classes;

const code = `
function sign(number) {
  return number < 0 ? 'negative' : 'positive';
}
function unused() {
  return 1;
}
`;
const otherCode = `
function sign(number) {
  if (number < 0) {
    return 'negative';
  }
  return 'positive';
}
`;

// What a test file reports after loading `source` and calling `sign`.
function cover(
  source: string,
  numbers: Array<number>,
  {filename = '/sign.js', reportLogic = false} = {},
): CoverageMapData {
  const context: {__coverage__?: CoverageMapData} = {};
  const instrumented = createInstrumenter({
    esModules: false,
    reportLogic,
  } as Parameters<typeof createInstrumenter>[0]).instrumentSync(
    source,
    filename,
  );
  runInNewContext(
    `${instrumented}\n${numbers.map(number => `sign(${number});`).join('\n')}`,
    context,
  );
  return structuredClone(context.__coverage__!);
}

function edit(
  coverage: CoverageMapData,
  change: (file: FileCoverageData & {hash?: string}) => void,
): CoverageMapData {
  for (const file of Object.values(coverage)) {
    change(file as FileCoverageData);
  }
  return coverage;
}

function mergeAll(results: Array<CoverageMapData>) {
  const coverageMap = createCoverageMap({});
  const merger = new CoverageMerger(coverageMap);
  for (const result of structuredClone(results)) {
    merger.merge(result);
  }
  return coverageMap.toJSON();
}

function mergeAllWithIstanbul(results: Array<CoverageMapData>) {
  const coverageMap = createCoverageMap({});
  for (const result of structuredClone(results)) {
    coverageMap.merge(result);
  }
  return coverageMap.toJSON();
}

const plain = (value: unknown) => JSON.parse(JSON.stringify(value));

let istanbulMerge: jest.SpiedFunction<typeof FileCoverage.prototype.merge>;

beforeEach(() => {
  istanbulMerge = jest.spyOn(FileCoverage.prototype, 'merge');
});

afterEach(() => {
  istanbulMerge.mockRestore();
});

test('adds up the hits of a file without comparing its locations', () => {
  const results = [
    cover(code, [1]),
    cover(code, [-1, -2, 3]),
    cover(code, []),
    cover(code, [4]),
  ];

  const merged = mergeAll(results);

  expect(istanbulMerge).not.toHaveBeenCalled();
  expect(merged['/sign.js']).toMatchObject({
    b: {0: [2, 3]},
    f: {0: 5, 1: 0},
    s: {0: 5, 1: 0},
  });
  expect(plain(merged)).toEqual(plain(mergeAllWithIstanbul(results)));
});

test('keeps files that only some of the test files loaded', () => {
  const other = {filename: '/other.js'};
  const results = [
    cover(code, [1]),
    {...cover(code, [1]), ...cover(code, [1, 2], other)},
    cover(code, [-1], other),
  ];

  const merged = mergeAll(results);

  expect(istanbulMerge).not.toHaveBeenCalled();
  expect(Object.keys(merged)).toEqual(['/sign.js', '/other.js']);
  expect(plain(merged)).toEqual(plain(mergeAllWithIstanbul(results)));
});

test('accepts a coverage map', () => {
  const coverageMap = createCoverageMap({});
  const merger = new CoverageMerger(coverageMap);

  merger.merge(createCoverageMap(cover(code, [1])));
  merger.merge(createCoverageMap(cover(code, [-1])));

  expect(coverageMap.fileCoverageFor('/sign.js').f).toEqual({0: 2, 1: 0});
});

const withoutHash = (coverage: CoverageMapData) =>
  edit(coverage, file => {
    delete file.hash;
  });

test.each<[string, Array<CoverageMapData>]>([
  [
    'was transformed differently',
    [cover(code, [1]), cover(otherCode, [-1]), cover(otherCode, [2])],
  ],
  [
    // The merged file has the locations of both, so neither hash fits it.
    'was transformed differently in between',
    [cover(code, [1]), cover(otherCode, [-1]), cover(code, [2])],
  ],
  [
    'has no hash',
    [withoutHash(cover(code, [1])), withoutHash(cover(otherCode, [-1]))],
  ],
  [
    'has two statements at one location',
    [1, 2].map(number =>
      edit(cover(code, [number]), file => {
        file.statementMap[1] = file.statementMap[0];
      }),
    ),
  ],
  [
    'has two functions at one location',
    [1, 2].map(number =>
      edit(cover(code, [number]), file => {
        file.fnMap[1] = file.fnMap[0];
      }),
    ),
  ],
  [
    'has two branches at one location',
    [1, 2].map(number =>
      edit(cover(code, [number]), file => {
        file.branchMap[1] = file.branchMap[0];
        file.b[1] = [5, 5];
      }),
    ),
  ],
  [
    'tracks the outcome of its branches',
    [1, -1].map(number =>
      cover(
        'function sign(number) { return number < 0 || number > 5; }',
        [number],
        {reportLogic: true},
      ),
    ),
  ],
])('leaves a file to Istanbul when it %s', (_, results) => {
  const merged = mergeAll(results);

  expect(istanbulMerge).toHaveBeenCalledTimes(results.length - 1);
  expect(plain(merged)).toEqual(plain(mergeAllWithIstanbul(results)));
});
