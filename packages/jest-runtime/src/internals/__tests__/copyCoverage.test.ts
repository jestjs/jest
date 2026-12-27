/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {createCoverageMap} from 'istanbul-lib-coverage';

const location = (line: number) => ({
  end: {column: 1, line},
  start: {column: 0, line},
});

// What a test file has in `__coverage__`: every test file gets new objects.
const createCoverage = (hits: number, hash?: string, line = 1) => ({
  '/sum.js': {
    b: {0: [hits, 0]},
    bT: {0: [hits, 0]},
    branchMap: {
      0: {
        line,
        loc: location(line),
        locations: [location(line), location(line + 1)],
        type: 'if',
      },
    },
    f: {0: hits},
    fnMap: {
      0: {decl: location(line), line, loc: location(line), name: 'sum'},
    },
    ...(hash !== undefined && {hash}),
    inputSourceMap: {mappings: 'AAAA', sources: ['sum.ts'], version: 3},
    path: '/sum.js',
    s: {0: hits},
    statementMap: {0: location(line)},
  },
});

describe('copyCoverage', () => {
  let copyCoverage: typeof import('../copyCoverage').copyCoverage;

  beforeEach(() => {
    jest.resetModules();
    ({copyCoverage} = require('../copyCoverage'));
  });

  const getFile = (coverage: ReturnType<typeof createCoverage>) =>
    copyCoverage(coverage)['/sum.js'] as (typeof coverage)['/sum.js'];

  it('returns undefined without coverage', () => {
    expect(copyCoverage(undefined as any)).toBeUndefined();
  });

  it('shares the locations and source map of a file between test files', () => {
    const first = getFile(createCoverage(1, 'shared'));
    const second = getFile(createCoverage(2, 'shared'));

    expect(first).toEqual(createCoverage(1, 'shared')['/sum.js']);
    expect(second).toEqual(createCoverage(2, 'shared')['/sum.js']);
    expect(second.statementMap).toBe(first.statementMap);
    expect(second.fnMap).toBe(first.fnMap);
    expect(second.branchMap).toBe(first.branchMap);
    expect(second.inputSourceMap).toBe(first.inputSourceMap);
  });

  it('copies the hit counts for every test file', () => {
    getFile(createCoverage(1, 'hits'));
    const coverage = createCoverage(2, 'hits');
    const copy = getFile(coverage);

    coverage['/sum.js'].s[0]++;
    coverage['/sum.js'].f[0]++;
    coverage['/sum.js'].b[0][0]++;
    coverage['/sum.js'].bT[0][0]++;

    expect(copy).toEqual(createCoverage(2, 'hits')['/sum.js']);
  });

  it('copies everything when the hash differs', () => {
    getFile(createCoverage(1, 'before', 1));

    expect(getFile(createCoverage(1, 'after', 5))).toEqual(
      createCoverage(1, 'after', 5)['/sum.js'],
    );
  });

  it('copies everything when there is no hash', () => {
    getFile(createCoverage(1, undefined, 1));

    expect(getFile(createCoverage(1, undefined, 5))).toEqual(
      createCoverage(1, undefined, 5)['/sum.js'],
    );
  });

  it('is not affected by merging an earlier copy', () => {
    const map = createCoverageMap(copyCoverage(createCoverage(1, 'merged')));
    map.merge(createCoverage(2, 'other', 5));

    expect(getFile(createCoverage(3, 'merged'))).toEqual(
      createCoverage(3, 'merged')['/sum.js'],
    );
  });
});
