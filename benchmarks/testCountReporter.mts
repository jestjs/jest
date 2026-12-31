/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {AggregatedResult, TestContext} from '@jest/test-result';

/** Fails the run unless exactly `BENCHMARK_TESTS` tests passed. */
export default class TestCountReporter {
  private error?: Error;

  onRunComplete(_testContexts: Set<TestContext>, results: AggregatedResult) {
    const expected = Number(process.env.BENCHMARK_TESTS);
    if (results.numPassedTests === expected) {
      return;
    }

    this.error = new Error(
      `expected ${expected} tests, but ${results.numPassedTests} passed`,
    );
    console.error(this.error.message);
  }

  // An error from here makes Jest exit with a non-zero code.
  getLastError() {
    return this.error;
  }
}
