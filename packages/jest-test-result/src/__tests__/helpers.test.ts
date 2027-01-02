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

describe('addResult', () => {
  test('sums the import durations of the test files', () => {
    const results = makeEmptyAggregatedTestResult();
    const a = {count: 1, selfTime: 1, totalTime: 2};

    addResult(results, {
      ...createEmptyTestResult(),
      importDurations: {'/a.js': a, '/b.js': {...a}},
    });
    addResult(results, {
      ...createEmptyTestResult(),
      importDurations: {'/a.js': {count: 2, selfTime: 10, totalTime: 20}},
    });
    addResult(results, createEmptyTestResult());

    expect(results.importDurations).toEqual({
      '/a.js': {count: 3, selfTime: 11, totalTime: 22},
      '/b.js': {count: 1, selfTime: 1, totalTime: 2},
    });
    // The result of the test file is not changed.
    expect(a).toEqual({count: 1, selfTime: 1, totalTime: 2});
  });

  test('has no import durations if no test file has them', () => {
    const results = makeEmptyAggregatedTestResult();

    addResult(results, createEmptyTestResult());

    expect(results).not.toHaveProperty('importDurations');
    expect(results).not.toHaveProperty('hasUnmeasuredImports');
  });

  test('has unmeasured imports if a test file has them', () => {
    const results = makeEmptyAggregatedTestResult();

    addResult(results, {
      ...createEmptyTestResult(),
      hasUnmeasuredImports: true,
    });
    addResult(results, createEmptyTestResult());

    expect(results.hasUnmeasuredImports).toBe(true);
  });
});
