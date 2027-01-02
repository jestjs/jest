/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
import {stripVTControlCharacters} from 'node:util';
import {
  type TestResult,
  type TimeBreakdown,
  createEmptyTestResult,
  makeEmptyAggregatedTestResult,
} from '@jest/test-result';
import getSummary from '../getSummary';
import type {SummaryOptions} from '../types';

jest.useFakeTimers().setSystemTime(10);

describe('getSummary', () => {
  test('does not print seed value when showSeed is false', () => {
    const summary = getSummary(makeEmptyAggregatedTestResult(), {
      estimatedTime: 0,
      showSeed: false,
    });

    expect(summary).toMatchSnapshot();
  });

  test('does print seed value when showSeed is true', () => {
    const summary = getSummary(makeEmptyAggregatedTestResult(), {
      estimatedTime: 0,
      seed: 55_555,
      showSeed: true,
    });

    expect(summary).toMatchSnapshot();
  });

  test('throws error is showSeed is true but seed is not present', () => {
    expect.assertions(1);

    try {
      getSummary(makeEmptyAggregatedTestResult(), {
        estimatedTime: 0,
        showSeed: true,
      });
    } catch (error) {
      expect(error).toBeInstanceOf(Error);
    }
  });
});

describe('time breakdown in getSummary', () => {
  const makeResult = ({
    environment = 0,
    import: load = 0,
    setup = 0,
    tests = 0,
    transform = 0,
  }: Partial<TimeBreakdown>): TestResult => {
    const loadTestFileEnd = 1000 + setup + load + transform;
    return {
      ...createEmptyTestResult(),
      perfStats: {
        ...createEmptyTestResult().perfStats,
        loadTestEnvironmentEnd: 1000 + environment,
        loadTestEnvironmentStart: 1000,
        loadTestFileEnd,
        loadTestFileStart: 1000 + setup,
        loadTestFileTransformTime: transform,
        runTestsEnd: loadTestFileEnd + tests,
        runTestsStart: loadTestFileEnd,
        setupAfterEnvEnd: 1000 + setup,
        setupAfterEnvStart: 1000,
      },
    };
  };

  const getTimeLine = (
    testResults: Array<TestResult>,
    runTime = 10_000,
    options?: SummaryOptions,
  ) =>
    stripVTControlCharacters(
      getSummary(
        {
          ...makeEmptyAggregatedTestResult(),
          startTime: Date.now() - runTime,
          testResults,
        },
        options ?? {showTimeBreakdown: true},
      ),
    )
      .split('\n')
      .at(-1);

  test('shows the share of each phase over all files, largest first', () => {
    expect(
      getTimeLine([
        makeResult({environment: 100, import: 200, setup: 300, tests: 400}),
        makeResult({import: 400, transform: 600}),
      ]),
    ).toBe(
      'Time:        10 s (import 30%, transform 30%, tests 20%, setup 15%, environment 5%)',
    );
  });

  test('comes before the estimated time', () => {
    expect(
      getTimeLine([makeResult({tests: 100})], 10_000, {
        estimatedTime: 12,
        showTimeBreakdown: true,
      }),
    ).toBe('Time:        10 s (tests 100%), estimated 12 s');
  });

  test('rounds the shares and leaves out those that round to zero', () => {
    expect(
      getTimeLine([
        makeResult({environment: 4, import: 990, setup: 0, tests: 6}),
      ]),
    ).toBe('Time:        10 s (import 99%, tests 1%)');
  });

  test('ignores files without the time that loading took', () => {
    const withoutLoad = createEmptyTestResult();
    withoutLoad.perfStats.loadTestEnvironmentEnd = 5000;

    expect(
      getTimeLine([withoutLoad, {} as TestResult, makeResult({setup: 100})]),
    ).toBe('Time:        10 s (setup 100%)');
  });

  // Guards against empty parentheses for runners that don't record the times.
  test('is left out when no file has the time that loading took', () => {
    expect(getTimeLine([createEmptyTestResult()])).toBe('Time:        10 s');
  });

  // Guards against printing `NaN%` when dividing by a total of zero.
  test('is left out when the phases took no time', () => {
    expect(getTimeLine([makeResult({})])).toBe('Time:        10 s');
  });

  test('is shown from five seconds on', () => {
    const testResults = [makeResult({tests: 100})];

    expect(getTimeLine(testResults, 4999)).toBe('Time:        4.999 s');
    expect(getTimeLine(testResults, 5000)).toBe(
      'Time:        5 s (tests 100%)',
    );
  });

  // Guards against changing the progress display and other callers.
  test('is left out unless requested', () => {
    expect(getTimeLine([makeResult({tests: 100})], 10_000, {})).toBe(
      'Time:        10 s',
    );
    expect(
      getSummary({
        ...makeEmptyAggregatedTestResult(),
        startTime: Date.now() - 10_000,
        testResults: [makeResult({tests: 100})],
      }),
    ).toMatch(/10 s$/);
  });
});
