/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {runInNewContext} from 'node:vm';
import istanbulCoverage, {
  type CoverageMapData,
  type FileCoverageData,
} from 'istanbul-lib-coverage';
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

// Has the same entries as `code` at other locations.
const movedCode = `\n${code}`;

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
  change: (file: FileCoverageData) => void,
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

test('adds up the hits of a file that has the same locations', () => {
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

test('does not change the counts that a reporter kept', () => {
  const results = [cover(code, [1]), cover(code, [2]), cover(code, [3])];
  const kept = results.map(result => {
    const {b, f, s} = result['/sign.js'] as FileCoverageData;
    for (const counts of Object.values(b)) {
      Object.freeze(counts);
    }
    return {b: Object.freeze(b), f: Object.freeze(f), s: Object.freeze(s)};
  });
  const coverageMap = createCoverageMap({});
  const merger = new CoverageMerger(coverageMap);

  for (const result of results) {
    merger.merge(result);
  }

  expect(istanbulMerge).not.toHaveBeenCalled();
  expect(coverageMap.fileCoverageFor('/sign.js').f).toEqual({0: 3, 1: 0});
  for (const {b, f} of kept) {
    expect(b).toEqual({0: [0, 1]});
    expect(f).toEqual({0: 1, 1: 0});
  }
});

test.each([
  ['with the same locations', [cover(code, [1]), cover(code, [2])]],
  ['with other locations', [cover(code, [1]), cover(otherCode, [2])]],
  [
    'that replace a file no test has loaded',
    [
      edit(cover(code, []), file => {
        Object.assign(file, {all: true});
      }),
      cover(code, [1]),
      cover(code, [2]),
    ],
  ],
])('keeps the hits of two coverage maps apart for results %s', (_, results) => {
  const coverageMaps = [createCoverageMap({}), createCoverageMap({})];
  const mergers = coverageMaps.map(
    coverageMap => new CoverageMerger(coverageMap),
  );
  const expected = plain(mergeAll(results));

  for (const result of results) {
    for (const merger of mergers) {
      merger.merge(result);
    }
  }

  expect(plain(coverageMaps)).toEqual([expected, expected]);
});

test('counts a branch without a count as not taken', () => {
  const results = [
    cover(code, [-1]),
    edit(cover(code, [-1]), file => {
      file.b[0].pop();
    }),
  ];

  const merged = mergeAll(results);

  expect(istanbulMerge).not.toHaveBeenCalled();
  expect(merged['/sign.js'].b).toEqual({0: [2, 0]});
  expect(plain(merged)).toEqual(plain(mergeAllWithIstanbul(results)));
});

test('uses the path of a file instead of its key', () => {
  const results = [1, 2].map(number => ({
    './sign.js': cover(code, [number])['/sign.js'],
  }));

  const merged = mergeAll(results);

  expect(istanbulMerge).not.toHaveBeenCalled();
  expect(Object.keys(merged)).toEqual(['/sign.js']);
  expect(plain(merged)).toEqual(plain(mergeAllWithIstanbul(results)));
});

// A reporter can give an entry another number, and keep the hash of the file.
const swap = (hits: 'f' | 's', map: 'fnMap' | 'statementMap') =>
  [cover(code, [1]), cover(code, [2])].map((coverage, index) =>
    edit(coverage, file => {
      if (index === 1) {
        for (const entries of [file[hits], file[map]]) {
          const first = entries[0];
          entries[0] = entries[1];
          entries[1] = first;
        }
      }
    }),
  );

test.each<[string, Array<CoverageMapData>]>([
  [
    'was transformed differently',
    [cover(code, [1]), cover(otherCode, [-1]), cover(otherCode, [2])],
  ],
  [
    // The merged file has the locations of both.
    'was transformed differently in between',
    [cover(code, [1]), cover(otherCode, [-1]), cover(code, [2])],
  ],
  [
    'has moved',
    [cover(code, [1]), cover(movedCode, [-1]), cover(movedCode, [2])],
  ],
  ['has another order of statements', swap('s', 'statementMap')],
  ['has another order of functions', swap('f', 'fnMap')],
  ...(
    [
      ['start', 'line'],
      ['start', 'column'],
      ['end', 'line'],
      ['end', 'column'],
    ] as const
  ).map(([side, unit]): [string, Array<CoverageMapData>] => [
    `has another ${side} ${unit} for a branch`,
    [
      cover(code, [1]),
      edit(cover(code, [2]), file => {
        file.branchMap[0].locations[0][side][unit]++;
      }),
    ],
  ]),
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
  ...(
    [
      ['s', 'statementMap'],
      ['f', 'fnMap'],
      ['b', 'branchMap'],
    ] as const
  ).flatMap(([hits, map]): Array<[string, Array<CoverageMapData>]> => {
    // Moves the first entry to key 7, so the keys don't start at 0.
    const renumber = (file: FileCoverageData) => {
      for (const entries of [file[hits], file[map]]) {
        entries[7] = entries[0];
        delete entries[0];
      }
    };
    return [
      [
        `has no count for an entry of ${map}`,
        [1, 2].map(number =>
          edit(cover(code, [number]), file => {
            delete file[hits][Object.keys(file[hits]).length - 1];
          }),
        ),
      ],
      [
        `skips a number in ${map}`,
        [1, 2].map(number => edit(cover(code, [number]), renumber)),
      ],
      [
        `has other counts in ${hits} than before`,
        [
          cover(code, [1]),
          edit(cover(code, [2]), file => {
            delete file[hits][0];
          }),
        ],
      ],
      [
        `has more entries in ${map} than before`,
        [
          cover(code, [1]),
          edit(cover(code, [2]), file => {
            // `movedCode` has the same entries at other locations.
            const moved = cover(movedCode, [2])['/sign.js'] as FileCoverageData;
            const count = Object.keys(file[hits]).length;
            file[hits][count] = moved[hits][0];
            file[map][count] = moved[map][0];
          }),
        ],
      ],
      [
        `numbers ${hits} differently than before`,
        [cover(code, [1]), edit(cover(code, [2]), renumber)],
      ],
    ];
  }),
  // A reporter can add a file that no test has loaded.
  ...[0, 1].map((placeholder): [string, Array<CoverageMapData>] => [
    `was not loaded by any test in result ${placeholder}`,
    [0, 1].map(index =>
      edit(cover(code, [1]), file => {
        if (index === placeholder) {
          Object.assign(file, {all: true});
        }
      }),
    ),
  ]),
  ...[0, 1].map((tracked): [string, Array<CoverageMapData>] => [
    `tracks the outcome of its branches in result ${tracked}`,
    [0, 1].map(index =>
      edit(cover(code, [1]), file => {
        if (index === tracked) {
          Object.assign(file, {bT: {}});
        }
      }),
    ),
  ]),
  [
    'tracks the outcome of its branches',
    [1, -1, 6].map(number =>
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
