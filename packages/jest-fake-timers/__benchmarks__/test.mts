/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Measures what fake timers cost a test file. Every case is one generated test
 * file.
 *
 * These cases call `useFakeTimers()` in `beforeEach` and `useRealTimers()` in
 * `afterEach`, around tests that only check which functions are fake:
 *
 *   all  fakes everything
 *   few  fakes only `setTimeout`, `clearTimeout` and `Intl`, which `doNotFake`
 *        has no name for
 *
 * These cases schedule many timers, each 1 ms after the previous one, and then
 * fire them all:
 *
 *   advance         one call to `advanceTimersByTime()` fires every timer
 *   advance-legacy  the same with the legacy fake timers
 *   step            one call to `advanceTimersByTime(1)` per timer
 *
 * This spawns the built CLI, so run `yarn build:js` first. Fake timers replace
 * globals of the test file's vm context, so the benchmark needs a real test
 * file. It covers only the `node` environment. `all` includes `Temporal` only
 * where Node has it, so compare results from the same Node version.
 *
 * To start the test, run:
 *   node packages/jest-fake-timers/__benchmarks__/test.mts
 *   node packages/jest-fake-timers/__benchmarks__/test.mts all
 *
 * The argument is the case, and is optional. Every case runs at two sizes: if
 * the cost per test or per timer is clearly higher at the larger size, a cost
 * grows faster than the size. `advance-legacy` and `step` always show this,
 * because they search all pending timers for each timer that fires.
 *
 * `per test` is the difference from the same tests without fake timers.
 * `per timer` includes scheduling the timer. The number of timers per run is
 * the same at both sizes, only how many are pending at once differs.
 */

import * as os from 'node:os';
import * as path from 'node:path';
import fs from 'graceful-fs';
import {reportResult} from '../../../benchmarks/reportResult.mts';
import {sampleJestWallTimes} from '../../../benchmarks/sampleJestWallTimes.mts';
import {formatSamples, median} from '../../../benchmarks/samples.mts';

const TEST_COUNTS = [2000, 10_000];
const PENDING_TIMER_COUNTS = [1000, 10_000];
const TIMERS_PER_RUN = 50_000;

const perTestSource = (
  useFakeTimers: string,
  expected: {date: boolean; setTimeout: boolean},
) => `
const testCount = Number(process.env.BENCHMARK_TESTS);
const RealDate = Date;
const realSetTimeout = setTimeout;

function checkFakes(expectFakeDate, expectFakeSetTimeout) {
  if (
    (Date !== RealDate) !== expectFakeDate ||
    (setTimeout !== realSetTimeout) !== expectFakeSetTimeout
  ) {
    throw new Error('the wrong functions are fake');
  }
}

beforeEach(() => {
  ${useFakeTimers}
});
afterEach(() => {
  ${useFakeTimers && 'jest.useRealTimers();'}
  checkFakes(false, false);
});

for (let index = 0; index < testCount; index++) {
  test('test ' + index, () => {
    checkFakes(${expected.date}, ${expected.setTimeout});
  });
}
`;

const NO_FAKE_TIMERS_SOURCE = perTestSource('', {
  date: false,
  setTimeout: false,
});

const PER_TEST_CASES = {
  all: perTestSource('jest.useFakeTimers();', {date: true, setTimeout: true}),
  few: perTestSource(
    `jest.useFakeTimers({
    doNotFake: [
      'Date',
      'Temporal',
      'cancelAnimationFrame',
      'cancelIdleCallback',
      'clearImmediate',
      'clearInterval',
      'hrtime',
      'nextTick',
      'performance',
      'queueMicrotask',
      'requestAnimationFrame',
      'requestIdleCallback',
      'setImmediate',
      'setInterval',
    ],
  });`,
    {date: false, setTimeout: true},
  ),
};

const timersSource = (useFakeTimers: string, fireTimers: string) => `
const pendingTimers = Number(process.env.BENCHMARK_PENDING_TIMERS);
const timersPerRun = Number(process.env.BENCHMARK_TIMERS);

test('fires every timer', () => {
  ${useFakeTimers}

  let fired = 0;
  for (let expected = 0; expected < timersPerRun; ) {
    for (let delay = 1; delay <= pendingTimers; delay++) {
      setTimeout(() => {
        fired++;
      }, delay);
    }
    expect(jest.getTimerCount()).toBe(pendingTimers);

    ${fireTimers}

    expected += pendingTimers;
    expect(fired).toBe(expected);
  }
});
`;

const PENDING_TIMERS_CASES = {
  advance: timersSource(
    'jest.useFakeTimers();',
    'jest.advanceTimersByTime(pendingTimers);',
  ),
  'advance-legacy': timersSource(
    'jest.useFakeTimers({legacyFakeTimers: true});',
    'jest.advanceTimersByTime(pendingTimers);',
  ),
  step: timersSource(
    'jest.useFakeTimers();',
    `for (let step = 0; step < pendingTimers; step++) {
      jest.advanceTimersByTime(1);
    }`,
  ),
};

const TEST_COUNT_REPORTER = path.resolve(
  import.meta.dirname,
  '../../../benchmarks/testCountReporter.mts',
);

function writeFixture(name: string, testSource: string) {
  const cwd = path.join(root, name);
  fs.mkdirSync(path.join(cwd, '__tests__'), {recursive: true});

  const manifest = {
    jest: {
      reporters: ['default', TEST_COUNT_REPORTER],
      testEnvironment: 'node',
      transform: {},
    },
    name: `jest-fake-timers-benchmark-${name}`,
    private: true,
    version: '0.0.0',
  };
  fs.writeFileSync(
    path.join(cwd, 'package.json'),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );
  fs.writeFileSync(
    path.join(cwd, '__tests__', 'benchmark.test.js'),
    testSource,
  );
  return cwd;
}

function timeTests(cwd: string, testCount: number) {
  return sampleJestWallTimes(cwd, {
    BENCHMARK_TESTS: String(testCount),
    // `JEST_JASMINE=1` in the shell makes Jest run `jest-jasmine2`.
    JEST_JASMINE: '',
  });
}

function timeTimers(cwd: string, pendingTimers: number, timersPerRun: number) {
  return sampleJestWallTimes(cwd, {
    BENCHMARK_PENDING_TIMERS: String(pendingTimers),
    BENCHMARK_TESTS: '1',
    BENCHMARK_TIMERS: String(timersPerRun),
    JEST_JASMINE: '',
  });
}

function measurePerTest(names: Array<string>) {
  const baselineCwd = writeFixture('none', NO_FAKE_TIMERS_SOURCE);
  const fixtures = names.map(name => ({
    cwd: writeFixture(
      name,
      PER_TEST_CASES[name as keyof typeof PER_TEST_CASES],
    ),
    name,
  }));

  for (const testCount of TEST_COUNTS) {
    const baselineSamples = timeTests(baselineCwd, testCount);
    const baseline = median(baselineSamples);

    for (const {cwd, name} of fixtures) {
      const totalSamples = timeTests(cwd, testCount);
      const total = median(totalSamples);
      const perTest = ((total - baseline) * 1000) / testCount;

      console.log(
        [
          `${name.padEnd(14)} ${String(testCount).padStart(6)} tests`,
          `total ${total.toFixed(0)} ms`,
          `without fake timers ${baseline.toFixed(0)} ms`,
          `per test ${perTest.toFixed(1)} µs`,
          `(total samples ${formatSamples(totalSamples)}, without samples ${formatSamples(baselineSamples)})`,
        ].join(' | '),
      );
      reportResult({
        name: `${name}, ${testCount} tests: per test`,
        unit: 'µs',
        value: perTest,
      });
    }
  }
}

function measurePendingTimers(name: keyof typeof PENDING_TIMERS_CASES) {
  const cwd = writeFixture(name, PENDING_TIMERS_CASES[name]);
  const startupSamples = timeTimers(cwd, 1, 1);
  const startup = median(startupSamples);

  for (const pendingTimers of PENDING_TIMER_COUNTS) {
    const totalSamples = timeTimers(cwd, pendingTimers, TIMERS_PER_RUN);
    const total = median(totalSamples);
    const perTimer = ((total - startup) * 1000) / TIMERS_PER_RUN;

    console.log(
      [
        `${name.padEnd(14)} ${String(pendingTimers).padStart(6)} pending timers`,
        `total ${total.toFixed(0)} ms`,
        `startup ${startup.toFixed(0)} ms`,
        `per timer ${perTimer.toFixed(2)} µs`,
        `(total samples ${formatSamples(totalSamples)}, startup samples ${formatSamples(startupSamples)})`,
      ].join(' | '),
    );
    reportResult({
      name: `${name}, ${pendingTimers} pending timers: per timer`,
      unit: 'µs',
      value: perTimer,
    });
  }
}

const args = process.argv.slice(2);
const caseNames = [
  ...Object.keys(PER_TEST_CASES),
  ...Object.keys(PENDING_TIMERS_CASES),
];

if (args.length > 1 || args.some(name => !caseNames.includes(name))) {
  throw new Error(`the only argument is a case (${caseNames.join(', ')})`);
}

const isSelected = (name: string) => args.length === 0 || args[0] === name;

const root = fs.mkdtempSync(
  path.join(os.tmpdir(), 'jest-fake-timers-benchmark-'),
);

try {
  const perTestNames = Object.keys(PER_TEST_CASES).filter(isSelected);
  if (perTestNames.length > 0) {
    measurePerTest(perTestNames);
  }

  for (const name of Object.keys(PENDING_TIMERS_CASES)) {
    if (isSelected(name)) {
      measurePendingTimers(name as keyof typeof PENDING_TIMERS_CASES);
    }
  }
} finally {
  fs.rmSync(root, {force: true, recursive: true});
}
