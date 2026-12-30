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
 * Use Node 22 to look for an `AsyncLocalStorage` that a test file leaves enabled.
 * Before Node 24, each one adds work to every promise. On Node 24 and later it
 * costs nothing here, so a good result there does not rule it out. `jest-circus`
 * creates one per test file, and disables it on teardown.
 */

import * as os from 'node:os';
import * as path from 'node:path';
import fs from 'graceful-fs';
import {median, timeJest} from '../../../benchmarks/timeJest.mts';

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

// An error from `getLastError` makes Jest exit with a non-zero code.
const TEST_COUNT_REPORTER = `
module.exports = class TestCountReporter {
  onRunComplete(_testContexts, results) {
    const expected = Number(process.env.BENCHMARK_TESTS);
    if (results.numPassedTests !== expected) {
      this.error = new Error(
        'expected ' + expected + ' tests, but ' + results.numPassedTests + ' passed',
      );
      console.error(this.error.message);
    }
  }

  getLastError() {
    return this.error;
  }
};
`;

function writeFixture(cwd: string, name: Case, fileCount: number) {
  fs.mkdirSync(path.join(cwd, '__tests__'), {recursive: true});

  const manifest = {
    jest: {
      reporters: ['default', '<rootDir>/testCountReporter.js'],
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
  fs.writeFileSync(path.join(cwd, 'testCountReporter.js'), TEST_COUNT_REPORTER);
  for (let file = 0; file < fileCount; file++) {
    fs.writeFileSync(
      path.join(cwd, '__tests__', `benchmark${file}.test.js`),
      CASES[name],
    );
  }
}

function timeFiles(name: Case, fileCount: number) {
  const cwd = path.join(root, `${name}-${fileCount}`);
  writeFixture(cwd, name, fileCount);
  return timeJest(cwd, {
    BENCHMARK_TESTS: String(fileCount * TESTS_PER_FILE),
    // `JEST_JASMINE=1` in the shell makes Jest run `jest-jasmine2`.
    JEST_JASMINE: '',
  });
}

function measure(name: Case, fileCount: number, startup: number) {
  const samples = timeFiles(name, fileCount);
  const total = median(samples);
  const perFile = (total - startup) / (fileCount - STARTUP_FILES);

  console.log(
    [
      `${name.padEnd(6)} ${String(fileCount).padStart(5)} files`,
      `total ${total.toFixed(0)} ms`,
      `startup ${startup.toFixed(0)} ms`,
      `per file ${perFile.toFixed(2)} ms`,
      `(total samples ${samples.map(sample => sample.toFixed(0)).join(' ')})`,
    ].join(' | '),
  );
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
  const emptyStartup = median(timeFiles('empty', STARTUP_FILES));
  const awaitsStartup = median(timeFiles('awaits', STARTUP_FILES));

  for (const fileCount of fileCounts) {
    const emptyPerFile = measure('empty', fileCount, emptyStartup);
    const awaitsPerFile = measure('awaits', fileCount, awaitsStartup);
    const microsecondsPerAwait =
      ((awaitsPerFile - emptyPerFile) * 1000) /
      (TESTS_PER_FILE * AWAITS_PER_TEST);

    console.log(
      `per await with ${fileCount} files: ${microsecondsPerAwait.toFixed(2)} µs`,
    );
  }
} finally {
  fs.rmSync(root, {force: true, recursive: true});
}
