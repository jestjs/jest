/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  type AssertionResult,
  type SerializableError,
  type Test,
  type TestCaseResult,
  type TestContext,
  type TestResult,
  unpackValue,
} from '@jest/test-result';
import type {Circus} from '@jest/types';
import type {
  PackedAssertionResult,
  SavedEvent,
  SavedTest,
  SavedTestResult,
} from './ShardWriter';

export type ReplayEvent = SavedEvent & {
  readCoverage?: () => Pick<TestResult, 'coverage' | 'v8Coverage'>;
};

type ReplayListeners = {
  onTestCaseResult: (test: Test, result: TestCaseResult) => Promise<void>;
  onTestCaseStart: (
    test: Test,
    info: Circus.TestCaseStartInfo,
  ) => Promise<void>;
  onTestFileResult: (test: Test, result: TestResult) => Promise<void>;
  onTestFileStart: (test: Test) => Promise<void>;
};

const unpackAssertionResult = <T extends AssertionResult>(
  result: PackedAssertionResult<T>,
): T =>
  ({
    ...result,
    failureDetails: result.failureDetails && unpackValue(result.failureDetails),
  }) as unknown as T;

const unpackTestResult = (result: SavedTestResult): TestResult => ({
  ...result,
  testExecError:
    result.testExecError &&
    (unpackValue(result.testExecError) as SerializableError),
  testResults: result.testResults.map(testResult =>
    unpackAssertionResult<AssertionResult>(testResult),
  ),
});

/** Emits the events of saved shards in place of running the tests. */
export default class ReplayRunner {
  private readonly _contexts: Array<TestContext>;
  private readonly _events: Array<ReplayEvent>;
  private readonly _tests: Map<string, Test>;

  constructor(
    contexts: Array<TestContext>,
    tests: Array<Test>,
    events: Array<ReplayEvent>,
  ) {
    this._contexts = contexts;
    this._events = events;
    this._tests = new Map(
      tests.map(test => [
        this._getTestKey(test.path, contexts.indexOf(test.context)),
        test,
      ]),
    );
  }

  async runTests(listeners: ReplayListeners): Promise<void> {
    for (const event of this._events) {
      switch (event.type) {
        case 'test-file-start':
          await listeners.onTestFileStart(this._findTest(event.test));
          break;
        case 'test-case-start':
          await listeners.onTestCaseStart(
            this._createTest(event.test),
            event.info,
          );
          break;
        case 'test-case-result':
          await listeners.onTestCaseResult(
            this._createTest(event.test),
            unpackAssertionResult(event.result),
          );
          break;
        case 'test-file-result':
          await listeners.onTestFileResult(this._findTest(event.test), {
            ...unpackTestResult(event.result),
            ...event.readCoverage?.(),
          });
          break;
      }
    }
  }

  private _getTestKey(testPath: string, project: number): string {
    return `${project}\0${testPath}`;
  }

  private _createTest({path, project}: SavedTest): Test {
    return {context: this._contexts[project], path};
  }

  private _findTest(test: SavedTest): Test {
    return (
      this._tests.get(this._getTestKey(test.path, test.project)) ??
      this._createTest(test)
    );
  }
}
