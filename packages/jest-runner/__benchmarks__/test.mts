/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Measures many small async test files in one process, to catch state that a
 * test file leaves behind and that slows down the files after it. There are two
 * cases, with the same number of files and tests:
 *
 *   empty   each test is an async function without an `await`
 *   awaits  each test awaits 50 promises
 *
 * This spawns the built CLI, so run `yarn build:js` first.
 *
 * To start the test, run:
 *   node packages/jest-runner/__benchmarks__/test.mts
 *   node packages/jest-runner/__benchmarks__/test.mts 1000
 *
 * The argument is the number of test files. Without it, each case runs with 100
 * and with 400 files: if `per file` is clearly higher at the larger size, each
 * file makes the next ones slower. `per file` leaves out `startup`, which is the
 * same fixture with one file. `per await` is the difference between the two
 * cases, divided by the number of awaits. It is close to the noise as long as
 * promises are cheap, and can be negative.
 *
 * `heap growth per file` comes from one more run, with `--expose-gc` and
 * `--logHeapUsage`. It is how much the heap grows from one file to the next,
 * over the second half of the files: the first files also pay for what Jest
 * loads once. Jest keeps the result of each file until the run ends, so it is
 * never zero. The tests open no handles, so a leak that needs an open socket or
 * timer does not show.
 *
 * Use Node 22 to look for an `AsyncLocalStorage` that a test file leaves enabled.
 * Before Node 24, each one adds work to every promise. On Node 24 and later it
 * costs nothing here, so a good result there does not rule it out. `jest-circus`
 * creates one per test file, and disables it on teardown.
 */

import * as os from 'node:os';
import * as path from 'node:path';
import fs from 'graceful-fs';
import {reportResult} from '../../../benchmarks/reportResult.mts';
import {runJestWithHeapUsage} from '../../../benchmarks/runJestWithHeapUsage.mts';
import {sampleJestWallTimes} from '../../../benchmarks/sampleJestWallTimes.mts';
import {formatSamples, median} from '../../../benchmarks/samples.mts';

const STARTUP_FILES = 1;
const DEFAULT_FILE_COUNTS = [100, 400];
const TESTS_PER_FILE = 10;
const AWAITS_PER_TEST = 50;

const CASES = {
  awaits: `
for (let index = 0; index < ${TESTS_PER_FILE}; index++) {
  test('test ' + index, async () => {
    let awaited = 0;
    for (let count = 0; count < ${AWAITS_PER_TEST}; count++) {
      awaited += await Promise.resolve(1);
    }
    expect(awaited).toBe(${AWAITS_PER_TEST});
  });
}
`,
  empty: `
for (let index = 0; index < ${TESTS_PER_FILE}; index++) {
  test('test ' + index, async () => {
    expect(${AWAITS_PER_TEST}).toBe(${AWAITS_PER_TEST});
  });
}
`,
};
type Case = keyof typeof CASES;

const TEST_COUNT_REPORTER = path.resolve(
  import.meta.dirname,
  '../../../benchmarks/testCountReporter.mts',
);
const HEAP_USAGE_REPORTER = path.resolve(
  import.meta.dirname,
  '../../../benchmarks/heapUsageReporter.mts',
);

function writeFixture(cwd: string, name: Case, fileCount: number) {
  fs.mkdirSync(path.join(cwd, '__tests__'), {recursive: true});

  const manifest = {
    jest: {
      reporters: ['default', TEST_COUNT_REPORTER, HEAP_USAGE_REPORTER],
      testEnvironment: 'node',
      transform: {},
    },
    name: `jest-runner-benchmark-${name}`,
    private: true,
    version: '0.0.0',
  };
  fs.writeFileSync(
    path.join(cwd, 'package.json'),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );
  for (let file = 0; file < fileCount; file++) {
    fs.writeFileSync(
      path.join(cwd, '__tests__', `benchmark${file}.test.js`),
      CASES[name],
    );
  }
}

const fixturePath = (name: Case, fileCount: number) =>
  path.join(root, `${name}-${fileCount}`);

const createEnv = (fileCount: number) => ({
  BENCHMARK_TESTS: String(fileCount * TESTS_PER_FILE),
  // `JEST_JASMINE=1` in the shell makes Jest run `jest-jasmine2`.
  JEST_JASMINE: '',
});

function timeFiles(name: Case, fileCount: number) {
  const cwd = fixturePath(name, fileCount);
  writeFixture(cwd, name, fileCount);
  return sampleJestWallTimes(cwd, createEnv(fileCount));
}

function measureHeapGrowthPerFile(name: Case, fileCount: number) {
  const heaps = runJestWithHeapUsage(
    fixturePath(name, fileCount),
    createEnv(fileCount),
  );
  const middle = Math.floor((heaps.length - 1) / 2);
  return (heaps.at(-1)! - heaps[middle]) / (heaps.length - 1 - middle);
}

function measure(name: Case, fileCount: number, startupSamples: Array<number>) {
  const startup = median(startupSamples);
  const totalSamples = timeFiles(name, fileCount);
  const total = median(totalSamples);
  const perFile = (total - startup) / (fileCount - STARTUP_FILES);
  const heapGrowthPerFile = measureHeapGrowthPerFile(name, fileCount);

  console.log(
    [
      `${name.padEnd(6)} ${String(fileCount).padStart(5)} files`,
      `total ${total.toFixed(0)} ms`,
      `startup ${startup.toFixed(0)} ms`,
      `per file ${perFile.toFixed(2)} ms`,
      `heap growth per file ${heapGrowthPerFile.toFixed(0)} B`,
      `(total samples ${formatSamples(totalSamples)}, startup samples ${formatSamples(startupSamples)})`,
    ].join(' | '),
  );
  reportResult({
    name: `${name}, ${fileCount} files: per file`,
    unit: 'ms',
    value: perFile,
  });
  reportResult({
    name: `${name}, ${fileCount} files: heap growth per file`,
    unit: 'B',
    value: heapGrowthPerFile,
  });
  return perFile;
}

const args = process.argv.slice(2);
const fileCounts = args.length === 0 ? DEFAULT_FILE_COUNTS : args.map(Number);

if (
  args.length > 1 ||
  fileCounts.some(
    fileCount => !Number.isSafeInteger(fileCount) || fileCount <= STARTUP_FILES,
  )
) {
  throw new Error(
    `the only argument is a number of test files above ${STARTUP_FILES}`,
  );
}

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jest-runner-benchmark-'));

try {
  const emptyStartup = timeFiles('empty', STARTUP_FILES);
  const awaitsStartup = timeFiles('awaits', STARTUP_FILES);

  for (const fileCount of fileCounts) {
    const emptyPerFile = measure('empty', fileCount, emptyStartup);
    const awaitsPerFile = measure('awaits', fileCount, awaitsStartup);
    const microsecondsPerAwait =
      ((awaitsPerFile - emptyPerFile) * 1000) /
      (TESTS_PER_FILE * AWAITS_PER_TEST);

    console.log(
      `per await with ${fileCount} files: ${microsecondsPerAwait.toFixed(2)} µs`,
    );
    reportResult({
      name: `${fileCount} files: per await`,
      unit: 'µs',
      value: microsecondsPerAwait,
    });
  }

  if (Number(process.versions.node.split('.', 1)[0]) >= 24) {
    console.log(
      `note: an AsyncLocalStorage that stays enabled does not show on Node ${process.versions.node}, use Node 22 to look for one`,
    );
  }
} finally {
  fs.rmSync(root, {force: true, recursive: true});
}
