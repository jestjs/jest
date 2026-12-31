/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Measures the fixed cost of each test, most of all in `jest-circus`. Every
 * case is one generated test file with many tests that do close to nothing:
 *
 *   concurrent      all tests in one `describe`, each an async
 *                   `test.concurrent`
 *   fixtures        groups of 10 tests, each group in a `describe` with its own
 *                   80 KB fixture from a `beforeAll`
 *   flat            all tests in one `describe`
 *   hooks           all tests in one `describe` with a `beforeEach` and an
 *                   `afterEach`
 *   nested          groups of 10 tests, each group inside 5 nested `describe`
 *                   blocks
 *   nestedFixtures  as `fixtures`, with the tests in a nested `describe`
 *
 * The two fixture cases are there for memory: a fixture that stays reachable
 * until the file ends adds 8 KB per test to the heap.
 *
 * This spawns the built CLI, so run `yarn build:js` first. `jest-circus` runs
 * inside the test file's vm context, and the test environment decides what a read
 * of a global costs there. A benchmark that calls it from plain Node misses that
 * cost.
 *
 * To start the test, run:
 *   node packages/jest-circus/__benchmarks__/test.mts
 *   node packages/jest-circus/__benchmarks__/test.mts nested
 *   node packages/jest-circus/__benchmarks__/test.mts 10000 nested
 *
 * The arguments are the number of tests and the case, both optional. Without a
 * number, a case runs with 10,000 and with 50,000 tests: if `per test` is
 * clearly higher at the larger size, a cost grows faster than the number of
 * tests. `startup` is the same fixture with one test, because a file without
 * tests fails. `tests` is `total` minus `startup`, and includes what the rest
 * of Jest does per test, such as reporting its result. To compare two
 * revisions, use `yarn compare-benchmark`.
 *
 * `heap per test` comes from one more run of each size, with `--expose-gc` and
 * `--logHeapUsage`. It is the heap when the file's tests are done, minus the
 * same for the fixture with one test, so it counts what a test leaves behind
 * until the file ends and not what it allocates while it runs.
 */

import * as os from 'node:os';
import * as path from 'node:path';
import fs from 'graceful-fs';
import {reportResult} from '../../../benchmarks/reportResult.mts';
import {runJestWithHeapUsage} from '../../../benchmarks/runJestWithHeapUsage.mts';
import {sampleJestWallTimes} from '../../../benchmarks/sampleJestWallTimes.mts';
import {formatSamples, median} from '../../../benchmarks/samples.mts';

const STARTUP_TESTS = 1;
const DEFAULT_TEST_COUNTS = [10_000, 50_000];

// A helper that defines the tests would be on their stacks, and keep the fixture.
const createFixtureGroups = (wrapTests: (tests: string) => string) => `
const TESTS_PER_GROUP = 10;
const FIXTURE_LENGTH = 10_000;

for (let start = 0; start < testCount; start += TESTS_PER_GROUP) {
  const end = Math.min(start + TESTS_PER_GROUP, testCount);
  describe('group ' + start, () => {
    let fixture;
    beforeAll(() => {
      fixture = new Array(FIXTURE_LENGTH).fill(1.5);
    });
    ${wrapTests(`
    for (let index = start; index < end; index++) {
      test('test ' + index, () => {
        if (fixture.length !== FIXTURE_LENGTH) throw new Error('no fixture');
      });
    }`)}
  });
}
`;

const CASES = {
  concurrent: `
describe('concurrent', () => {
  for (let index = 0; index < testCount; index++) {
    test.concurrent('test ' + index, async () => {});
  }
});
`,
  fixtures: createFixtureGroups(tests => tests),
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
  nestedFixtures: createFixtureGroups(
    tests => `describe('nested', () => {${tests}});`,
  ),
};

const TEST_COUNT_REPORTER = path.resolve(
  import.meta.dirname,
  '../../../benchmarks/testCountReporter.mts',
);
const HEAP_USAGE_REPORTER = path.resolve(
  import.meta.dirname,
  '../../../benchmarks/heapUsageReporter.mts',
);

function writeFixture(cwd: string, name: string, testSource: string) {
  fs.mkdirSync(path.join(cwd, '__tests__'), {recursive: true});

  const manifest = {
    jest: {
      reporters: ['default', TEST_COUNT_REPORTER, HEAP_USAGE_REPORTER],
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
  fs.writeFileSync(
    path.join(cwd, '__tests__', 'benchmark.test.js'),
    `const testCount = Number(process.env.BENCHMARK_TESTS);\n${testSource}`,
  );
}

const createEnv = (count: number) => ({
  BENCHMARK_TESTS: String(count),
  // `JEST_JASMINE=1` in the shell makes Jest run `jest-jasmine2`.
  JEST_JASMINE: '',
});

const timeTests = (cwd: string, count: number) =>
  sampleJestWallTimes(cwd, createEnv(count));

const measureHeap = (cwd: string, count: number) =>
  runJestWithHeapUsage(cwd, createEnv(count))[0];

const args = process.argv.slice(2);
const lastArg = args.at(-1);
const onlyCase =
  lastArg !== undefined && Object.hasOwn(CASES, lastArg)
    ? args.pop()
    : undefined;
const testCounts = args.length === 0 ? DEFAULT_TEST_COUNTS : args.map(Number);

if (
  args.length > 1 ||
  testCounts.some(
    testCount => !Number.isSafeInteger(testCount) || testCount <= STARTUP_TESTS,
  )
) {
  throw new Error(
    `the arguments must be a number of tests above ${STARTUP_TESTS}, a case (${Object.keys(CASES).join(', ')}), or both in that order`,
  );
}

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jest-circus-benchmark-'));

try {
  for (const [name, testSource] of Object.entries(CASES)) {
    if (onlyCase !== undefined && name !== onlyCase) continue;

    const cwd = path.join(root, name);
    writeFixture(cwd, name, testSource);

    const startupSamples = timeTests(cwd, STARTUP_TESTS);
    const startup = median(startupSamples);
    const startupHeap = measureHeap(cwd, STARTUP_TESTS);

    for (const testCount of testCounts) {
      const totalSamples = timeTests(cwd, testCount);
      const total = median(totalSamples);
      const tests = total - startup;
      const microsecondsPerTest = (tests * 1000) / (testCount - STARTUP_TESTS);
      const heapPerTest =
        (measureHeap(cwd, testCount) - startupHeap) /
        (testCount - STARTUP_TESTS);

      console.log(
        [
          `${name.padEnd(14)} ${String(testCount).padStart(6)} tests`,
          `total ${total.toFixed(0)} ms`,
          `startup ${startup.toFixed(0)} ms`,
          `tests ${tests.toFixed(0)} ms`,
          `per test ${microsecondsPerTest.toFixed(1)} µs`,
          `heap per test ${heapPerTest.toFixed(0)} B`,
          `(total samples ${formatSamples(totalSamples)}, startup samples ${formatSamples(startupSamples)})`,
        ].join(' | '),
      );
      reportResult({
        name: `${name}, ${testCount} tests: per test`,
        unit: 'µs',
        value: microsecondsPerTest,
      });
      reportResult({
        name: `${name}, ${testCount} tests: heap per test`,
        unit: 'B',
        value: heapPerTest,
      });
    }
  }
} finally {
  fs.rmSync(root, {force: true, recursive: true});
}
