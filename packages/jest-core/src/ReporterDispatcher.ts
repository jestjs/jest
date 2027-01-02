/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  CoverageReporter,
  DefaultReporter,
  type Reporter,
  type ReporterOnStartOptions,
} from '@jest/reporters';
import type {
  AggregatedResult,
  Test,
  TestCaseResult,
  TestContext,
  TestResult,
} from '@jest/test-result';
import type {Circus} from '@jest/types';
import type {ReporterConstructor} from './TestScheduler';

export default class ReporterDispatcher {
  private _reporters: Array<Reporter>;

  constructor() {
    this._reporters = [];
  }

  register(reporter: Reporter): void {
    this._reporters.push(reporter);
  }

  unregister(reporterConstructor: ReporterConstructor): void {
    this._reporters = this._reporters.filter(
      reporter => !(reporter instanceof reporterConstructor),
    );
  }

  async onTestFileResult(
    test: Test,
    testResult: TestResult,
    results: AggregatedResult,
  ): Promise<void> {
    for (const reporter of this._reporters) {
      if (reporter.onTestFileResult) {
        await reporter.onTestFileResult(test, testResult, results);
      } else if (reporter.onTestResult) {
        await reporter.onTestResult(test, testResult, results);
      }
    }

    // Release memory if unused later.
    testResult.coverage = undefined;
    testResult.console = undefined;
    testResult.importDurations = undefined;
    testResult.v8Coverage = undefined;
  }

  async onTestFileStart(test: Test): Promise<void> {
    for (const reporter of this._reporters) {
      if (reporter.onTestFileStart) {
        await reporter.onTestFileStart(test);
      } else if (reporter.onTestStart) {
        await reporter.onTestStart(test);
      }
    }
  }

  async onRunStart(
    results: AggregatedResult,
    options: ReporterOnStartOptions,
  ): Promise<void> {
    for (const reporter of this._reporters) {
      if (reporter.onRunStart) {
        await reporter.onRunStart(results, options);
      }
    }
  }

  async onTestCaseStart(
    test: Test,
    testCaseStartInfo: Circus.TestCaseStartInfo,
  ): Promise<void> {
    for (const reporter of this._reporters) {
      if (reporter.onTestCaseStart) {
        await reporter.onTestCaseStart(test, testCaseStartInfo);
      }
    }
  }

  async onTestCaseResult(
    test: Test,
    testCaseResult: TestCaseResult,
  ): Promise<void> {
    for (const reporter of this._reporters) {
      if (reporter.onTestCaseResult) {
        await reporter.onTestCaseResult(test, testCaseResult);
      }
    }
  }

  async onRunComplete(
    testContexts: Set<TestContext>,
    results: AggregatedResult,
  ): Promise<void> {
    // Coverage is input to custom reporters, regardless of their output order.
    for (const reporter of this._reporters) {
      if (reporter instanceof CoverageReporter) {
        try {
          results.coverageMap = await reporter.getCoverageMap(testContexts);
        } catch {
          // Thrown again by this reporter's own `onRunComplete` below, so the
          // reporters ahead of it still run.
        }
      }
    }

    for (const reporter of this._reporters) {
      if (reporter.onRunComplete) {
        await reporter.onRunComplete(testContexts, results);
      }
    }
  }

  /**
   * `DefaultReporter` wraps the output streams and keeps a timer until its
   * `onRunComplete`, which an error from another reporter can skip.
   */
  releaseOutput(): void {
    // The first reporter that wrapped the streams has the original ones.
    for (const reporter of [...this._reporters].reverse()) {
      if (reporter instanceof DefaultReporter) {
        try {
          // The `onRunComplete` of a subclass can be what threw the error.
          DefaultReporter.prototype.onRunComplete.call(reporter);
        } catch {
          // The caller rethrows the error that ended the run.
        }
      }
    }
  }

  // Return a list of last errors for every reporter
  getErrors(): Array<Error> {
    return this._reporters.reduce<Array<Error>>((list, reporter) => {
      const error = reporter.getLastError?.();
      return error ? [...list, error] : list;
    }, []);
  }

  hasErrors(): boolean {
    return this.getErrors().length > 0;
  }
}
