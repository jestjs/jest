/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import formatTestResults from '../formatTestResults';
import {createEmptyTestResult} from '../helpers';
import type {AggregatedResult, AssertionResult, TestResult} from '../types';

describe('formatTestResults', () => {
  it('includes test full name', () => {
    const assertion = {
      fullName: 'TestedModule#aMethod when some condition is met returns true',
      status: 'passed',
      title: 'returns true',
    } as AssertionResult;

    const results = {
      testResults: [
        {
          numFailingTests: 0,
          perfStats: {end: 2, runtime: 1, slow: false, start: 1},
          testResults: [assertion],
        },
      ],
    } as AggregatedResult;

    const result = formatTestResults(results, undefined, null);
    expect(result.testResults[0].assertionResults[0].fullName).toEqual(
      assertion.fullName,
    );
  });

  it.each([
    ['a finished file', {}],
    ['a file that failed to run', {testExecError: {message: 'failed'}}],
    ['a skipped file', {skipped: true}],
  ])('includes the memory usage of %s', (_, testResult) => {
    const results = {
      testResults: [
        {
          memoryUsage: 1234,
          numFailingTests: 0,
          perfStats: {end: 2, runtime: 1, slow: false, start: 1},
          testResults: [],
          ...testResult,
        },
      ],
    } as unknown as AggregatedResult;

    expect(
      formatTestResults(results, undefined, null).testResults[0].memoryUsage,
    ).toBe(1234);
  });

  it('should mark result status to skipped', () => {
    const skippedAssertion = {
      fullName: 'Pending test',
      status: 'pending',
      title: 'is still pending',
    } as AssertionResult;

    const skippedResults = {
      testResults: [
        {
          numFailingTests: 0,
          numPassingTests: 0,
          numPendingTests: 2,
          numTodoTests: 2,
          perfStats: {end: 2, runtime: 1, slow: false, start: 1},
          testResults: [skippedAssertion],
        },
      ],
    } as AggregatedResult;

    const result = formatTestResults(skippedResults, undefined, null);
    expect(result.testResults[0].assertionResults[0].status).toEqual(
      skippedAssertion.status,
    );
  });

  it.each([
    ['a passed file', undefined],
    ['a failed file', {message: 'afterAll failed', stack: ''}],
  ])('includes the retried setups of %s', (_, testExecError) => {
    const retriedSetups = [
      {failedAttempts: 1, status: 'passed' as const, titles: ['block']},
    ];
    const results = {
      testResults: [
        {
          numPendingTests: 0,
          perfStats: {end: 2, runtime: 1, slow: false, start: 1},
          retriedSetups,
          testExecError,
          testResults: [] as Array<AssertionResult>,
        },
      ],
    } as AggregatedResult;

    const result = formatTestResults(results, undefined, null);
    expect(result.testResults[0].retriedSetups).toEqual(retriedSetups);
  });

  it('should mark result status to focused', () => {
    const focusedAssertion = {
      fullName: 'Focused test',
      status: 'focused',
      title: 'focused test',
    } as AssertionResult;

    const focusedResults = {
      testResults: [
        {
          numFailingTests: 0,
          numPassingTests: 1,
          numPendingTests: 1,
          numTodoTests: 2,
          perfStats: {end: 2, runtime: 1, slow: false, start: 1},
          testResults: [focusedAssertion],
        },
      ],
    } as AggregatedResult;

    const result = formatTestResults(focusedResults, undefined, null);
    expect(result.testResults[0].assertionResults[0].status).toEqual(
      focusedAssertion.status,
    );
  });

  describe('time breakdown', () => {
    const format = (result: Partial<TestResult>) =>
      formatTestResults({
        testResults: [
          {
            ...createEmptyTestResult(),
            perfStats: {
              ...createEmptyTestResult().perfStats,
              loadTestFileEnd: 20,
              loadTestFileStart: 0,
              runTestsEnd: 30,
              runTestsStart: 20,
            },
            ...result,
          },
        ],
      } as AggregatedResult).testResults[0];

    it.each<[string, Partial<TestResult>]>([
      ['passed', {}],
      ['skipped', {skipped: true}],
      ['failed', {testExecError: {message: 'afterAll failed', stack: ''}}],
    ])('is included for a %s file', (status, result) => {
      expect(format(result)).toMatchObject({
        status,
        timeBreakdown: {
          environment: 0,
          import: 20,
          setup: 0,
          tests: 10,
          transform: 0,
        },
      });
    });

    // Guards against made-up times for runners that don't record them.
    it('is left out without the time that loading took', () => {
      expect(
        format({perfStats: createEmptyTestResult().perfStats}).timeBreakdown,
      ).toBeUndefined();
    });
  });
});
