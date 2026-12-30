/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Measures what the snapshots of one large test file cost. Every test in the
 * generated file has one snapshot:
 *
 *   match  every test runs, and its snapshot passes
 *   skip   only the first test runs, as with `-t`. Jest marks the snapshots of
 *          all other tests as checked, so that they are not obsolete.
 *   write  every test runs, and there is no snapshot file yet
 *
 * `match` and `skip` include loading the snapshot file, and `write` includes
 * sorting and saving it.
 *
 * This spawns the built CLI, so run `yarn build:js` first. `jest-snapshot` runs
 * inside the test file's vm context, where reads of globals are slow. A
 * benchmark that calls `SnapshotState` from plain Node misses that cost.
 *
 * To start the test, run:
 *   node packages/jest-snapshot/__benchmarks__/test.mts
 *   node packages/jest-snapshot/__benchmarks__/test.mts skip
 *
 * `baseline` is the same test file with the same tests skipped, but without
 * snapshots. `snapshots` is `total` minus `baseline`. If `per snapshot` is
 * clearly higher at the larger size, a cost grows faster than the number of
 * snapshots. To compare two revisions, read `snapshots`, and alternate between
 * the two builds.
 */

import * as assert from 'node:assert';
import * as os from 'node:os';
import * as path from 'node:path';
import fs from 'graceful-fs';
import {saveSnapshotFile} from '@jest/snapshot-utils';
import {median, timeJest} from '../../../benchmarks/timeJest.mts';

const CASES = ['match', 'skip', 'write'] as const;
type Case = (typeof CASES)[number];

const SNAPSHOT_COUNTS = [2000, 10_000];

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
    const {added, matched, unchecked} = results.snapshot;
    try {
      assert.deepStrictEqual(
        {
          added,
          matched,
          passed: results.numPassedTests,
          skipped: results.numPendingTests,
          unchecked,
        },
        {
          added: name === 'write' ? snapshots : 0,
          matched: name === 'write' ? 0 : snapshots,
          passed,
          skipped: testCount - passed,
          unchecked: 0,
        },
      );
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
  fs.writeFileSync(
    path.join(cwd, '__tests__', 'benchmark.test.js'),
    TEST_SOURCE,
  );
}

function timeCase(cwd: string, name: Case, count: number) {
  const snapshotPath = path.join(
    cwd,
    '__tests__',
    '__snapshots__',
    'benchmark.test.js.snap',
  );
  const writtenPath = path.join(cwd, 'written.txt');
  const env = {
    BENCHMARK_CASE: name,
    BENCHMARK_SNAPSHOT_PATH: snapshotPath,
    BENCHMARK_TESTS: String(count),
    BENCHMARK_WRITTEN_PATH: writtenPath,
    // On CI, Jest does not write new snapshots.
    CI: 'false',
    // `JEST_JASMINE=1` in the shell makes Jest run `jest-jasmine2`.
    JEST_JASMINE: '',
  };

  fs.rmSync(snapshotPath, {force: true});
  const baselineSamples = timeJest(cwd, {...env, BENCHMARK_SNAPSHOTS: 'false'});

  const snapshotData = Object.fromEntries(
    Array.from({length: count}, (_, id) => [`test ${id} 1`, getSnapshot(id)]),
  );
  saveSnapshotFile(snapshotData, snapshotPath);
  const expectedFile = fs.readFileSync(snapshotPath, 'utf8');
  if (name === 'write') {
    fs.rmSync(snapshotPath);
  }

  const totalSamples = timeJest(cwd, {...env, BENCHMARK_SNAPSHOTS: 'true'});

  const actualFile = fs.readFileSync(
    name === 'write' ? writtenPath : snapshotPath,
    'utf8',
  );
  assert.ok(actualFile === expectedFile, `"${name}" changed the snapshot file`);

  return {baselineSamples, totalSamples};
}

const formatSamples = (samples: Array<number>) =>
  samples.map(sample => sample.toFixed(0)).join(' ');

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

    for (const count of SNAPSHOT_COUNTS) {
      const {baselineSamples, totalSamples} = timeCase(root, name, count);
      const baseline = median(baselineSamples);
      const total = median(totalSamples);
      const snapshots = total - baseline;

      console.log(
        [
          `${name.padEnd(5)} ${String(count).padStart(6)} snapshots`,
          `total ${total.toFixed(0)} ms`,
          `baseline ${baseline.toFixed(0)} ms`,
          `snapshots ${snapshots.toFixed(0)} ms`,
          `per snapshot ${((snapshots * 1000) / count).toFixed(1)} µs`,
          `(total samples ${formatSamples(totalSamples)}, baseline samples ${formatSamples(baselineSamples)})`,
        ].join(' | '),
      );
    }
  }
} finally {
  fs.rmSync(root, {force: true, recursive: true});
}
