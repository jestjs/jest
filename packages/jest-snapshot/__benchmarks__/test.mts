/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Measures what the snapshots of one large test file cost. In these cases, every
 * test in the generated file has one snapshot:
 *
 *   match  every test runs, and its snapshot passes
 *   skip   only the first test runs, as with `-t`. Jest marks the snapshots of
 *          all other tests as checked, so that they are not obsolete.
 *   write  every test runs, and there is no snapshot file yet
 *
 * `match` and `skip` include loading the snapshot file, and `write` includes
 * sorting and saving it.
 *
 * In these cases, the file has one test with one snapshot that does not match,
 * so they measure printing the diff:
 *
 *   changed  most lines with an `id` differ
 *   wrapped  the same, and the received value is nested one level deeper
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
 * `baseline` is the same test file with the same tests skipped, but without
 * snapshots. `snapshots` is `total` minus `baseline`. If `per snapshot` is
 * clearly higher at the larger size, a cost grows faster than the number of
 * snapshots. `per object` is always higher at the larger size, because the line
 * diff grows faster than its input. To compare two revisions, use
 * `yarn compare-benchmark`.
 */

import * as assert from 'node:assert';
import * as os from 'node:os';
import * as path from 'node:path';
import fs from 'graceful-fs';
import {saveSnapshotFile} from '@jest/snapshot-utils';
import {reportResult} from '../../../benchmarks/reportResult.mts';
import {sampleJestWallTimes} from '../../../benchmarks/sampleJestWallTimes.mts';
import {formatSamples, median} from '../../../benchmarks/samples.mts';

const CASES = ['match', 'skip', 'write', 'changed', 'wrapped'] as const;
type Case = (typeof CASES)[number];

const SNAPSHOT_COUNTS = [2000, 10_000];
const DIFF_OBJECT_COUNTS = [1000, 4000];

const isDiffCase = (name: Case) => name === 'changed' || name === 'wrapped';

// Sorting is cheapest when the names are already in order. This prime does not
// divide any of the counts, so its multiples give every test its own number.
const NAME_STEP = 7919;

const TEST_SOURCE = `
const testCount = Number(process.env.BENCHMARK_TESTS);
const onlyFirst = process.env.BENCHMARK_CASE === 'skip';
const useSnapshots = process.env.BENCHMARK_SNAPSHOTS === 'true';

for (let index = 0; index < testCount; index++) {
  const testFn = onlyFirst && index > 0 ? test.skip : test;
  const id = (index * ${NAME_STEP}) % testCount;
  testFn('test ' + id, () => {
    const user = {active: true, id, name: 'user ' + id, tags: ['a', 'b']};
    if (useSnapshots) {
      expect(user).toMatchSnapshot();
    } else {
      expect(user).toBeDefined();
    }
  });
}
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
    process.env.BENCHMARK_CASE === 'wrapped' ? {payload: value} : value;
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

const getSnapshot = (id: number) => `
{
  "active": true,
  "id": ${id},
  "name": "user ${id}",
  "tags": [
    "a",
    "b",
  ],
}
`;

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
      BENCHMARK_CASE: name,
      BENCHMARK_SNAPSHOT_PATH: snapshotPath,
      BENCHMARK_SNAPSHOTS: useSnapshots,
      BENCHMARK_TESTS: tests,
      BENCHMARK_WRITTEN_PATH: writtenPath,
    } = process.env;
    const testCount = Number(tests);
    const passed = name === 'skip' ? 1 : testCount;
    const snapshots = useSnapshots === 'true' ? passed : 0;
    const isDiffCase = name === 'changed' || name === 'wrapped';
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
        {
          added: name === 'write' ? snapshots : 0,
          matched: name === 'write' || isDiffCase ? 0 : snapshots,
          passed,
          skipped: testCount - passed,
          unchecked: 0,
          unmatched: isDiffCase ? snapshots : 0,
        },
      );
      if (isDiffCase) {
        // This failure is expected, and \`sampleJestWallTimes\` needs a zero
        // exit code.
        results.snapshot.failure = false;
      }
      if (name === 'write' && snapshots > 0) {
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

function writeFixture(cwd: string) {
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
}

function timeCase(cwd: string, name: Case, count: number) {
  fs.writeFileSync(
    path.join(cwd, '__tests__', 'benchmark.test.js'),
    isDiffCase(name) ? DIFF_TEST_SOURCE : TEST_SOURCE,
  );
  const snapshotPath = path.join(
    cwd,
    '__tests__',
    '__snapshots__',
    'benchmark.test.js.snap',
  );
  const writtenPath = path.join(cwd, 'written.txt');
  const env = {
    BENCHMARK_CASE: name,
    BENCHMARK_OBJECTS: String(count),
    BENCHMARK_SNAPSHOT_PATH: snapshotPath,
    BENCHMARK_TESTS: String(isDiffCase(name) ? 1 : count),
    BENCHMARK_WRITTEN_PATH: writtenPath,
    // On CI, Jest does not write new snapshots.
    CI: 'false',
    // `JEST_JASMINE=1` in the shell makes Jest run `jest-jasmine2`.
    JEST_JASMINE: '',
  };

  fs.rmSync(snapshotPath, {force: true});
  const baselineSamples = sampleJestWallTimes(cwd, {
    ...env,
    BENCHMARK_SNAPSHOTS: 'false',
  });

  const snapshotData = isDiffCase(name)
    ? {'diff 1': getUsersSnapshot(count)}
    : Object.fromEntries(
        Array.from({length: count}, (_, id) => [
          `test ${id} 1`,
          getSnapshot(id),
        ]),
      );
  saveSnapshotFile(snapshotData, snapshotPath);
  const expectedFile = fs.readFileSync(snapshotPath, 'utf8');
  if (name === 'write') {
    fs.rmSync(snapshotPath);
  }

  const totalSamples = sampleJestWallTimes(cwd, {
    ...env,
    BENCHMARK_SNAPSHOTS: 'true',
  });

  const actualFile = fs.readFileSync(
    name === 'write' ? writtenPath : snapshotPath,
    'utf8',
  );
  assert.ok(actualFile === expectedFile, `"${name}" changed the snapshot file`);

  return {baselineSamples, totalSamples};
}

const onlyCase = process.argv[2] as Case | undefined;
assert.ok(
  onlyCase === undefined || CASES.includes(onlyCase),
  `Unknown case "${onlyCase}", pass one of: ${CASES.join(', ')}`,
);

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jest-snapshot-benchmark-'));

try {
  writeFixture(root);

  for (const name of CASES) {
    if (onlyCase !== undefined && name !== onlyCase) continue;

    const unit = isDiffCase(name) ? 'object' : 'snapshot';
    const counts = isDiffCase(name) ? DIFF_OBJECT_COUNTS : SNAPSHOT_COUNTS;

    for (const count of counts) {
      const {baselineSamples, totalSamples} = timeCase(root, name, count);
      const baseline = median(baselineSamples);
      const total = median(totalSamples);
      const snapshots = total - baseline;
      const microsecondsPerUnit = (snapshots * 1000) / count;

      console.log(
        [
          `${name.padEnd(7)} ${String(count).padStart(6)} ${unit}s`,
          `total ${total.toFixed(0)} ms`,
          `baseline ${baseline.toFixed(0)} ms`,
          `snapshots ${snapshots.toFixed(0)} ms`,
          `per ${unit} ${microsecondsPerUnit.toFixed(1)} µs`,
          `(total samples ${formatSamples(totalSamples)}, baseline samples ${formatSamples(baselineSamples)})`,
        ].join(' | '),
      );
      reportResult({
        name: `${name}, ${count} ${unit}s: per ${unit}`,
        unit: 'µs',
        value: microsecondsPerUnit,
      });
    }
  }
} finally {
  fs.rmSync(root, {force: true, recursive: true});
}
