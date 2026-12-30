/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Measures the fixed cost that `jest-circus` adds to each test. Every case is
 * one generated test file with many empty tests:
 *
 *   flat    all tests in one `describe`
 *   nested  groups of 10 tests, each group inside 5 nested `describe` blocks
 *   hooks   all tests in one `describe` with a `beforeEach` and an `afterEach`
 *
 * This spawns the built CLI, so run `yarn build:js` first. `jest-circus` runs
 * inside the test file's vm context, where reads of globals are slow. A
 * benchmark that calls it from plain Node misses that cost.
 *
 * To start the test, run:
 *   node packages/jest-circus/__benchmarks__/test.mts
 *   node packages/jest-circus/__benchmarks__/test.mts 10000 nested
 *
 * The arguments are the number of tests and the case. `startup` is the same
 * fixture with one test, because a file without tests fails. `tests` is
 * `total` minus `startup`, and includes what the rest of Jest does per test,
 * such as reporting its result. To compare two revisions, read `tests`, and
 * alternate between the two builds.
 */

import * as os from 'node:os';
import * as path from 'node:path';
import fs from 'graceful-fs';
import {median, timeJest} from '../../../benchmarks/timeJest.mts';

const STARTUP_TESTS = 1;

const CASES = {
  flat: `
describe('flat', () => {
  for (let index = 0; index < testCount; index++) {
    test('test ' + index, () => {});
  }
});
`,
  hooks: `
describe('hooks', () => {
  beforeEach(() => {});
  afterEach(() => {});

  for (let index = 0; index < testCount; index++) {
    test('test ' + index, () => {});
  }
});
`,
  nested: `
const DEPTH = 5;
const TESTS_PER_GROUP = 10;

function describeNested(depth, defineTests) {
  describe('level ' + depth, () => {
    if (depth === DEPTH) {
      defineTests();
    } else {
      describeNested(depth + 1, defineTests);
    }
  });
}

for (let start = 0; start < testCount; start += TESTS_PER_GROUP) {
  const end = Math.min(start + TESTS_PER_GROUP, testCount);
  describeNested(1, () => {
    for (let index = start; index < end; index++) {
      test('test ' + index, () => {});
    }
  });
}
`,
};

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

function writeFixture(cwd: string, name: string, testSource: string) {
  fs.mkdirSync(path.join(cwd, '__tests__'), {recursive: true});

  const manifest = {
    jest: {
      reporters: ['default', '<rootDir>/testCountReporter.js'],
      testEnvironment: 'node',
      transform: {},
    },
    name: `jest-circus-benchmark-${name}`,
    private: true,
    version: '0.0.0',
  };
  fs.writeFileSync(
    path.join(cwd, 'package.json'),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );
  fs.writeFileSync(path.join(cwd, 'testCountReporter.js'), TEST_COUNT_REPORTER);
  fs.writeFileSync(
    path.join(cwd, '__tests__', 'benchmark.test.js'),
    `const testCount = Number(process.env.BENCHMARK_TESTS);\n${testSource}`,
  );
}

const testCount = Number(process.argv[2] ?? 10_000);
if (!Number.isSafeInteger(testCount) || testCount <= STARTUP_TESTS) {
  throw new Error(`the number of tests must be above ${STARTUP_TESTS}`);
}

const onlyCase = process.argv[3];
if (onlyCase !== undefined && !Object.hasOwn(CASES, onlyCase)) {
  throw new Error(`the case must be one of: ${Object.keys(CASES).join(', ')}`);
}

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jest-circus-benchmark-'));

try {
  for (const [name, testSource] of Object.entries(CASES)) {
    if (onlyCase !== undefined && name !== onlyCase) continue;

    const cwd = path.join(root, name);
    writeFixture(cwd, name, testSource);

    const startup = median(
      timeJest(cwd, {BENCHMARK_TESTS: String(STARTUP_TESTS)}),
    );
    const samples = timeJest(cwd, {BENCHMARK_TESTS: String(testCount)});
    const total = median(samples);
    const tests = total - startup;
    const microsecondsPerTest = (tests * 1000) / (testCount - STARTUP_TESTS);

    console.log(
      `${name.padEnd(6)}  total ${total.toFixed(0)} ms   startup ${startup.toFixed(
        0,
      )} ms   tests ${tests.toFixed(0)} ms   per test ${microsecondsPerTest.toFixed(
        1,
      )} µs   (samples ${samples.map(sample => sample.toFixed(0)).join(' ')})`,
    );
  }
} finally {
  fs.rmSync(root, {force: true, recursive: true});
}
