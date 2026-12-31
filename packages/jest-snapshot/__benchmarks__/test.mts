/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Measures what snapshots cost. In these cases one large test file has one
 * snapshot per test:
 *
 *   match  every test runs, and its snapshot passes
 *   skip   only the first test runs, as with `-t`. Jest marks the snapshots of
 *          all other tests as checked, so that they are not obsolete.
 *   write  every test runs, and there is no snapshot file yet
 *
 * In these cases one test makes many snapshots that pass, so that the cost of
 * running a test does not hide the cost of a snapshot:
 *
 *   calls     a small object
 *   calls-ci  the same with `CI=true`, where Jest writes no new snapshots
 *   large     an array of objects that prints as about 100 lines
 *
 * In this case many test files have five tests with one passing snapshot each:
 *
 *   files  what loading and checking a small snapshot file costs
 *
 * In these cases one test has one snapshot that does not match, so they measure
 * printing the diff:
 *
 *   changed  most lines with an `id` differ
 *   wrapped  the same, and the received value is nested one level deeper
 *
 * Every case except `write` includes loading the snapshot file, and `write`
 * includes sorting and saving it.
 *
 * This spawns the built CLI, so run `yarn build:js` first. `jest-snapshot` runs
 * inside the test file's vm context, and the test environment decides what a read
 * of a global costs there. A benchmark that calls `SnapshotState` from plain Node
 * misses that cost.
 *
 * To start the test, run:
 *   node packages/jest-snapshot/__benchmarks__/test.mts
 *   node packages/jest-snapshot/__benchmarks__/test.mts skip
 *
 * `baseline` is the same test files with the same tests skipped, but without
 * snapshots and snapshot files. `snapshots` is `total` minus `baseline`. If
 * `per snapshot` or `per file` is clearly higher at the larger size, a cost
 * grows faster than the size. `per object` is always higher at the larger size,
 * because the line diff grows faster than its input. To compare two revisions,
 * use `yarn compare-benchmark`.
 *
 * Jest loads `jest-snapshot` and creates the state of a test file whether or
 * not the file has snapshots, so `baseline` includes that. To compare it
 * between two revisions, read `baseline` of `files`.
 */

import * as assert from 'node:assert';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {saveSnapshotFile} from '@jest/snapshot-utils';
import {reportResult} from '../../../benchmarks/reportResult.mts';
import {sampleJestWallTimes} from '../../../benchmarks/sampleJestWallTimes.mts';
import {formatSamples, median} from '../../../benchmarks/samples.mts';

type Shape = {
  /** Snapshots per test. */
  readonly calls: number;
  readonly files: number;
  /** Objects in the value of a case that prints a diff. */
  readonly objects?: number;
  /** Tests per file. */
  readonly tests: number;
};

type BenchmarkCase = {
  readonly ci?: boolean;
  /** The one snapshot does not match, and Jest prints the diff. */
  readonly diff?: 'changed' | 'wrapped';
  readonly largeValue?: boolean;
  readonly onlyFirstTest?: boolean;
  readonly shapes: ReadonlyArray<Shape>;
  readonly unit: 'file' | 'object' | 'snapshot';
  readonly write?: boolean;
};

const manyTests: ReadonlyArray<Shape> = [2000, 10_000].map(tests => ({
  calls: 1,
  files: 1,
  tests,
}));
const manyCalls: ReadonlyArray<Shape> = [20_000, 100_000].map(calls => ({
  calls,
  files: 1,
  tests: 1,
}));
const largeDiffs: ReadonlyArray<Shape> = [1000, 4000].map(objects => ({
  calls: 1,
  files: 1,
  objects,
  tests: 1,
}));

const CASES: Record<string, BenchmarkCase> = {
  calls: {shapes: manyCalls, unit: 'snapshot'},
  'calls-ci': {ci: true, shapes: manyCalls, unit: 'snapshot'},
  changed: {diff: 'changed', shapes: largeDiffs, unit: 'object'},
  files: {
    shapes: [100, 500].map(files => ({calls: 1, files, tests: 5})),
    unit: 'file',
  },
  large: {
    largeValue: true,
    shapes: [500, 2000].map(calls => ({calls, files: 1, tests: 1})),
    unit: 'snapshot',
  },
  match: {shapes: manyTests, unit: 'snapshot'},
  skip: {onlyFirstTest: true, shapes: manyTests, unit: 'snapshot'},
  wrapped: {diff: 'wrapped', shapes: largeDiffs, unit: 'object'},
  write: {shapes: manyTests, unit: 'snapshot', write: true},
};

// Sorting is cheapest when the names are already in order. This prime does not
// divide any of the test counts, so its multiples give every test its own
// number.
const NAME_STEP = 7919;

// Snapshot keys start with the names of the `describe` blocks, so the keys of a
// file share a long prefix.
const BLOCK_NAMES = ['UserList', 'with a user that is active'];
const LARGE_VALUE_LENGTH = 12;

const TEST_SOURCE = `
const testCount = Number(process.env.BENCHMARK_TESTS);
const callCount = Number(process.env.BENCHMARK_CALLS);
const onlyFirst = process.env.BENCHMARK_ONLY_FIRST === 'true';
const useLargeValue = process.env.BENCHMARK_LARGE_VALUE === 'true';
const useSnapshots = process.env.BENCHMARK_SNAPSHOTS === 'true';

const createUser = id => ({
  active: true,
  id,
  name: 'user ' + id,
  tags: ['a', 'b'],
});
const createUsers = id =>
  Array.from({length: ${LARGE_VALUE_LENGTH}}, (_, offset) =>
    createUser(id + offset),
  );

describe(${JSON.stringify(BLOCK_NAMES[0])}, () => {
  describe(${JSON.stringify(BLOCK_NAMES[1])}, () => {
    for (let index = 0; index < testCount; index++) {
      const testFn = onlyFirst && index > 0 ? test.skip : test;
      const id = (index * ${NAME_STEP}) % testCount;
      testFn('renders user ' + id, () => {
        const value = useLargeValue ? createUsers(id) : createUser(id);
        for (let call = 0; call < callCount; call++) {
          if (useSnapshots) {
            expect(value).toMatchSnapshot();
          } else {
            expect(value).toBeDefined();
          }
        }
      });
    }
  });
});
`;

const DIFF_TEST_SOURCE = `
const objectCount = Number(process.env.BENCHMARK_OBJECTS);
const useSnapshots = process.env.BENCHMARK_SNAPSHOTS === 'true';

test('diff', () => {
  const value = {
    users: Array.from({length: objectCount}, (_, index) => ({
      id: index * 3,
      name: 'user ' + (index % 7),
    })),
  };
  const received =
    process.env.BENCHMARK_DIFF === 'wrapped' ? {payload: value} : value;
  if (useSnapshots) {
    expect(received).toMatchSnapshot();
    // Jest fails the test with these errors when it ends.
    const [error] = expect.getState().suppressedErrors;
    expect.setState({suppressedErrors: []});
    const lastId = value.users.at(-1).id;
    expect(error.message).toMatch(new RegExp('[+] +"id": ' + lastId + ','));
  } else {
    expect(received).toBeDefined();
  }
});
`;

const printUser = (id: number, indentation: string) =>
  [
    '{',
    '  "active": true,',
    `  "id": ${id},`,
    `  "name": "user ${id}",`,
    '  "tags": [',
    '    "a",',
    '    "b",',
    '  ],',
    '}',
  ]
    .map(line => indentation + line)
    .join('\n');

function printValue(id: number, largeValue: boolean) {
  if (!largeValue) {
    return printUser(id, '');
  }

  const users = Array.from(
    {length: LARGE_VALUE_LENGTH},
    (_, offset) => `${printUser(id + offset, '  ')},`,
  );
  return ['[', ...users, ']'].join('\n');
}

function getSnapshotData({calls, tests}: Shape, largeValue: boolean) {
  const snapshotData: Record<string, string> = {};
  for (let id = 0; id < tests; id++) {
    const snapshot = `\n${printValue(id, largeValue)}\n`;
    for (let count = 1; count <= calls; count++) {
      const key = `${BLOCK_NAMES.join(' ')} renders user ${id} ${count}`;
      snapshotData[key] = snapshot;
    }
  }
  return snapshotData;
}

const getUsersSnapshot = (objectCount: number) => {
  const users = Array.from(
    {length: objectCount},
    (_, id) => `    {
      "id": ${id},
      "name": "user ${id % 7}",
    },
`,
  );
  return `
{
  "users": [
${users.join('')}  ],
}
`;
};

// An error from `getLastError` makes Jest exit with a non-zero code.
const RESULT_REPORTER = `
const assert = require('node:assert');
const fs = require('node:fs');

module.exports = class ResultReporter {
  onRunComplete(_testContexts, results) {
    const {
      BENCHMARK_EXPECTED: expected,
      BENCHMARK_SNAPSHOT_PATH: snapshotPath,
      BENCHMARK_WRITTEN_PATH: writtenPath,
    } = process.env;
    const {added, matched, unchecked, unmatched} = results.snapshot;
    try {
      assert.deepStrictEqual(
        {
          added,
          matched,
          passed: results.numPassedTests,
          skipped: results.numPendingTests,
          unchecked,
          unmatched,
        },
        JSON.parse(expected),
      );
      if (unmatched > 0) {
        // This failure is expected, and \`sampleJestWallTimes\` needs a zero
        // exit code.
        results.snapshot.failure = false;
      }
      if (added > 0) {
        // The next run has to write the file again.
        fs.renameSync(snapshotPath, writtenPath);
      }
    } catch (error) {
      this.error = error;
      console.error(error);
    }
  }

  getLastError() {
    return this.error;
  }
};
`;

const SNAPSHOT_DIRECTORY = path.join('__tests__', '__snapshots__');
const getTestFileName = (file: number) => `benchmark-${file}.test.js`;

function writeFixture(cwd: string, fileCount: number, testSource: string) {
  fs.rmSync(cwd, {force: true, recursive: true});
  fs.mkdirSync(path.join(cwd, '__tests__'), {recursive: true});

  const manifest = {
    jest: {
      reporters: ['default', '<rootDir>/resultReporter.js'],
      testEnvironment: 'node',
      transform: {},
    },
    name: 'jest-snapshot-benchmark',
    private: true,
    version: '0.0.0',
  };
  fs.writeFileSync(
    path.join(cwd, 'package.json'),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );
  fs.writeFileSync(path.join(cwd, 'resultReporter.js'), RESULT_REPORTER);
  for (let file = 0; file < fileCount; file++) {
    fs.writeFileSync(
      path.join(cwd, '__tests__', getTestFileName(file)),
      testSource,
    );
  }
}

function timeCase(cwd: string, benchmarkCase: BenchmarkCase, shape: Shape) {
  const {
    ci = false,
    diff,
    largeValue = false,
    onlyFirstTest = false,
    write = false,
  } = benchmarkCase;
  const {calls, files, objects = 0, tests} = shape;
  const isDiff = diff !== undefined;

  writeFixture(cwd, files, isDiff ? DIFF_TEST_SOURCE : TEST_SOURCE);

  const snapshotPaths = Array.from({length: files}, (_, file) =>
    path.join(cwd, SNAPSHOT_DIRECTORY, `${getTestFileName(file)}.snap`),
  );
  const writtenPath = path.join(cwd, 'written.txt');
  const passed = files * (onlyFirstTest ? 1 : tests);
  const snapshots = passed * calls;
  const getEnv = (useSnapshots: boolean) => ({
    BENCHMARK_CALLS: String(calls),
    BENCHMARK_DIFF: diff ?? '',
    BENCHMARK_EXPECTED: JSON.stringify({
      added: useSnapshots && write ? snapshots : 0,
      matched: useSnapshots && !write && !isDiff ? snapshots : 0,
      passed,
      skipped: files * tests - passed,
      unchecked: 0,
      unmatched: useSnapshots && isDiff ? snapshots : 0,
    }),
    BENCHMARK_LARGE_VALUE: String(largeValue),
    BENCHMARK_OBJECTS: String(objects),
    BENCHMARK_ONLY_FIRST: String(onlyFirstTest),
    BENCHMARK_SNAPSHOTS: String(useSnapshots),
    // Only `write` adds snapshots, and it has one test file.
    BENCHMARK_SNAPSHOT_PATH: snapshotPaths[0],
    BENCHMARK_TESTS: String(tests),
    BENCHMARK_WRITTEN_PATH: writtenPath,
    // On CI, Jest does not write new snapshots.
    CI: String(ci),
    // `JEST_JASMINE=1` in the shell makes Jest run `jest-jasmine2`.
    JEST_JASMINE: '',
  });

  const baselineSamples = sampleJestWallTimes(cwd, getEnv(false));

  const snapshotData = isDiff
    ? {'diff 1': getUsersSnapshot(objects)}
    : getSnapshotData(shape, largeValue);
  for (const snapshotPath of snapshotPaths) {
    saveSnapshotFile(snapshotData, snapshotPath);
  }
  const expectedFile = fs.readFileSync(snapshotPaths[0], 'utf8');
  if (write) {
    fs.rmSync(snapshotPaths[0]);
  }

  const totalSamples = sampleJestWallTimes(cwd, getEnv(true));

  const resultPaths = write ? [writtenPath] : snapshotPaths;
  for (const snapshotPath of resultPaths) {
    assert.ok(
      fs.readFileSync(snapshotPath, 'utf8') === expectedFile,
      `the run changed ${snapshotPath}`,
    );
  }

  return {baselineSamples, totalSamples};
}

const onlyCase = process.argv[2];
assert.ok(
  onlyCase === undefined || Object.hasOwn(CASES, onlyCase),
  `Unknown case "${onlyCase}", pass one of: ${Object.keys(CASES).join(', ')}`,
);

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jest-snapshot-benchmark-'));

try {
  for (const [name, benchmarkCase] of Object.entries(CASES)) {
    if (onlyCase !== undefined && name !== onlyCase) continue;

    for (const shape of benchmarkCase.shapes) {
      const {baselineSamples, totalSamples} = timeCase(
        path.join(root, 'fixture'),
        benchmarkCase,
        shape,
      );
      const baseline = median(baselineSamples);
      const total = median(totalSamples);
      const snapshots = total - baseline;
      const {calls, files, objects = 0, tests} = shape;
      const unitCounts = {
        file: files,
        object: objects,
        snapshot: files * tests * calls,
      };
      const {unit} = benchmarkCase;
      const microsecondsPerUnit = (snapshots * 1000) / unitCounts[unit];
      const size =
        objects > 0
          ? `1 snapshot of ${objects} objects`
          : `${files} files x ${tests} tests x ${calls} snapshots`;

      console.log(
        [
          `${name.padEnd(8)} ${size}`,
          `total ${total.toFixed(0)} ms`,
          `baseline ${baseline.toFixed(0)} ms`,
          `snapshots ${snapshots.toFixed(0)} ms`,
          `per ${unit} ${microsecondsPerUnit.toFixed(1)} µs`,
          `(total samples ${formatSamples(totalSamples)}, baseline samples ${formatSamples(baselineSamples)})`,
        ].join(' | '),
      );
      reportResult({
        name: `${name}, ${size}: per ${unit}`,
        unit: 'µs',
        value: microsecondsPerUnit,
      });
      if (unit === 'file') {
        reportResult({
          name: `${name}, ${size}: baseline`,
          unit: 'ms',
          value: baseline,
        });
      }
    }
  }
} finally {
  fs.rmSync(root, {force: true, recursive: true});
}
