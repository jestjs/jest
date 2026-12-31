/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {TestResult} from '@jest/test-result';
import {
  IstanbulCoverageWriter,
  type IstanbulRecord,
  TestCoverageReader,
} from '../testCoverage';

const getFileCoverage = (path: string, hits: number, column = 0) => {
  const location = {end: {column: 9, line: 1}, start: {column, line: 1}};
  return {
    b: {0: [hits, 0]},
    branchMap: {
      0: {
        line: 1,
        loc: location,
        locations: [location, location],
        type: 'if',
      },
    },
    f: {0: hits},
    fnMap: {0: {decl: location, line: 1, loc: location, name: 'test'}},
    hash: `hash of ${path} ${column}`,
    path,
    s: {0: hits},
    statementMap: {0: location},
  };
};

const createReader = (records: Array<IstanbulRecord>) => {
  const reader = new TestCoverageReader();
  for (const record of records) {
    if (record.type === 'istanbul-layout') {
      reader.addLayout(record.layout);
    } else if (record.type === 'istanbul-hits') {
      reader.addHits(record.hits);
    }
  }
  return reader;
};

test('restores Istanbul coverage, and saves equal parts once', () => {
  const testFiles = [
    {
      '/a.js': getFileCoverage('/a.js', 1),
      '/b.js': getFileCoverage('/b.js', 0),
    },
    {
      '/a.js': getFileCoverage('/a.js', 2),
      '/b.js': getFileCoverage('/b.js', 0),
    },
    {'/a.js': getFileCoverage('/a.js', 1, 4)},
  ];
  const records: Array<IstanbulRecord> = [];
  const writer = new IstanbulCoverageWriter(record => records.push(record));

  const saved = testFiles.map(coverage => writer.writeTestCoverage(coverage));

  const getCount = (type: IstanbulRecord['type']) =>
    records.filter(record => record.type === type).length;
  expect(getCount('istanbul-layout')).toBe(3);
  expect(getCount('istanbul-hits')).toBe(3);
  const reader = createReader(records);
  expect(saved.map(coverage => reader.readTestCoverage(coverage))).toEqual(
    testFiles.map(coverage => ({coverage})),
  );
});

test('refers to the locations of a total only if they are the same', () => {
  const records: Array<IstanbulRecord> = [];
  const writer = new IstanbulCoverageWriter(record => records.push(record));
  writer.writeTestCoverage({'/a.js': getFileCoverage('/a.js', 1)});
  const total = getFileCoverage('/a.js', 5);

  expect(writer.writeTotal(total)).toBe(true);
  const record = records.at(-1)!;
  expect(
    record.type === 'istanbul-coverage' &&
      createReader(records).readTotal(record.layout, record.hits),
  ).toEqual({data: total, kind: 'istanbul'});

  expect(writer.writeTotal({...total, statementMap: {}})).toBe(false);
  expect(writer.writeTotal(getFileCoverage('/other.js', 1))).toBe(false);
});

test('restores V8 coverage, without scripts that were not saved', () => {
  const functions = [
    {
      functionName: 'test',
      isBlockCoverage: true,
      ranges: [{count: 1, endOffset: 9, startOffset: 0}],
    },
  ];
  const sourceMap = {
    mappings: 'AAAA',
    names: [],
    sources: ['/a.ts'],
    sourcesContent: ['original'],
    version: 3 as const,
  };
  const reader = new TestCoverageReader();
  reader.addScript({
    id: 7,
    kind: 'v8',
    results: [
      {count: 2, functions: '[]'},
      {count: 1, functions: JSON.stringify(functions)},
    ],
    transform: {code: 'compiled', sourceMap},
    url: '/a.ts',
  });

  const expected: Pick<TestResult, 'v8Coverage'> = {
    v8Coverage: [
      {
        codeTransformResult: {
          code: 'compiled',
          originalCode: 'original',
          // @ts-expect-error: only set in a merge
          sourceMap,
          sourceMapPath: null,
        },
        result: {functions, scriptId: '7', url: '/a.ts'},
      },
    ],
  };
  expect(
    reader.readTestCoverage({
      kind: 'v8',
      results: [
        [7, 1],
        [8, 0],
      ],
    }),
  ).toEqual(expected);
});
