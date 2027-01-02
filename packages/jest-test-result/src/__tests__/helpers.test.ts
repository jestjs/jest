/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  addResult,
  createEmptyTestResult,
  makeCollectedTestResult,
  makeEmptyAggregatedTestResult,
} from '../helpers';
import type {AssertionResult} from '../types';

const makeAssertion = (status: AssertionResult['status']): AssertionResult =>
  ({status, title: status}) as AssertionResult;

describe('addResult', () => {
  test('counts warnings without failing the test file', () => {
    const aggregatedResults = makeEmptyAggregatedTestResult();
    addResult(aggregatedResults, {
      ...createEmptyTestResult(),
      numPassingTests: 1,
      numWarnTests: 2,
    });
    addResult(aggregatedResults, {...createEmptyTestResult(), numWarnTests: 1});

    expect(aggregatedResults).toMatchObject({
      numFailedTestSuites: 0,
      numFailedTests: 0,
      numPassedTestSuites: 2,
      numPassedTests: 1,
      numTotalTests: 4,
      numWarnTests: 3,
    });
  });

  test('adds up results with and without a warning counter', () => {
    const aggregatedResults = makeEmptyAggregatedTestResult();
    addResult(aggregatedResults, {
      ...createEmptyTestResult(),
      numPassingTests: 1,
    });
    addResult(aggregatedResults, {...createEmptyTestResult(), numWarnTests: 1});
    addResult(aggregatedResults, {
      ...createEmptyTestResult(),
      numPassingTests: 1,
    });

    expect(aggregatedResults.numTotalTests).toBe(3);
    expect(aggregatedResults.numWarnTests).toBe(1);
  });

  test.each([undefined, 0])(
    'leaves the warning counter out when a runner returns %p',
    numWarnTests => {
      const aggregatedResults = makeEmptyAggregatedTestResult();
      addResult(aggregatedResults, {
        ...createEmptyTestResult(),
        numPassingTests: 1,
        numWarnTests,
      });

      expect(aggregatedResults.numTotalTests).toBe(1);
      expect(aggregatedResults).not.toHaveProperty('numWarnTests');
    },
  );
});

describe('makeCollectedTestResult', () => {
  test('tallies per-status counts, treating skipped/other as pending', () => {
    const result = makeCollectedTestResult(
      [
        makeAssertion('passed'),
        makeAssertion('passed'),
        makeAssertion('failed'),
        makeAssertion('todo'),
        makeAssertion('pending'),
        makeAssertion('skipped'),
        makeAssertion('disabled'),
      ],
      {displayName: undefined, testFilePath: '/some/file.test.js'},
    );

    expect(result.numPassingTests).toBe(2);
    expect(result.numFailingTests).toBe(1);
    expect(result.numTodoTests).toBe(1);
    // pending + skipped + disabled all count as pending.
    expect(result.numPendingTests).toBe(3);
    expect(result.testFilePath).toBe('/some/file.test.js');
    expect(result.testResults).toHaveLength(7);
  });

  test('carries the displayName and produces zero counts for no tests', () => {
    const displayName = {color: 'blue' as const, name: 'jasmine'};
    const result = makeCollectedTestResult([], {
      displayName,
      testFilePath: '/empty.test.js',
    });

    expect(result.displayName).toBe(displayName);
    expect(result.numPassingTests).toBe(0);
    expect(result.numPendingTests).toBe(0);
    expect(result.numTodoTests).toBe(0);
    expect(result.numFailingTests).toBe(0);
  });
});
