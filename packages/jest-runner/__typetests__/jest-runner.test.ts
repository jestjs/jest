/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {expect} from 'tstyche';
import type {TestCaseResult} from '@jest/test-result';
import type {Circus} from '@jest/types';
import {
  CallbackTestRunner,
  type CallbackTestRunnerInterface,
  type Config,
  EmittingTestRunner,
  type EmittingTestRunnerInterface,
  type OnTestFailure,
  type OnTestStart,
  type OnTestSuccess,
  type RunnerOperation,
  type RunnerOperations,
  type Test,
  type TestEvents,
  type TestFileOptions,
  type TestRunnerContext,
  type TestRunnerOptions,
  type TestWatcher,
  type UnsubscribeFn,
} from 'jest-runner';

const globalConfig = {} as Config.GlobalConfig;
const runnerContext = {} as TestRunnerContext;

// CallbackRunner

class CallbackRunner extends CallbackTestRunner {
  async runTests(
    tests: Array<Test>,
    watcher: TestWatcher,
    onStart: OnTestStart,
    onResult: OnTestSuccess,
    onFailure: OnTestFailure,
    options: TestRunnerOptions,
  ): Promise<void> {
    expect(this._globalConfig).type.toBe<Config.GlobalConfig>();
    expect(this._context).type.toBe<TestRunnerContext>();

    return;
  }
}

const callbackRunner = new CallbackRunner(globalConfig, runnerContext);

expect(callbackRunner.isSerial).type.toBe<boolean | undefined>();
expect(callbackRunner.supportsEventEmitters).type.toBe<false>();

// CallbackTestRunnerInterface

class CustomCallbackRunner implements CallbackTestRunnerInterface {
  readonly #maxConcurrency: number;
  readonly #globalConfig: Config.GlobalConfig;

  constructor(globalConfig: Config.GlobalConfig) {
    this.#globalConfig = globalConfig;
    this.#maxConcurrency = globalConfig.maxWorkers;
  }

  async runTests(
    tests: Array<Test>,
    watcher: TestWatcher,
    onStart: OnTestStart,
    onResult: OnTestSuccess,
    onFailure: OnTestFailure,
    options: TestRunnerOptions,
  ): Promise<void> {
    expect(this.#globalConfig).type.toBe<Config.GlobalConfig>();
    expect(this.#maxConcurrency).type.toBe<number>();

    return;
  }
}

expect<CallbackTestRunnerInterface>().type.toBeAssignableFrom(
  new CustomCallbackRunner(globalConfig),
);

// EmittingRunner

class EmittingRunner extends EmittingTestRunner {
  async runTests(
    tests: Array<Test>,
    watcher: TestWatcher,
    options: TestRunnerOptions,
  ): Promise<void> {
    expect(this._globalConfig).type.toBe<Config.GlobalConfig>();
    expect(this._context).type.toBe<TestRunnerContext>();

    return;
  }

  on<Name extends keyof TestEvents>(
    eventName: string,
    listener: (eventData: TestEvents[Name]) => void | Promise<void>,
  ): UnsubscribeFn {
    return () => {};
  }
}

const emittingRunner = new EmittingRunner(globalConfig, runnerContext);

expect(emittingRunner.isSerial).type.toBe<boolean | undefined>();
expect(emittingRunner.supportsEventEmitters).type.toBe<true>();

// EmittingTestRunnerInterface

class CustomEmittingRunner implements EmittingTestRunnerInterface {
  readonly #maxConcurrency: number;
  readonly #globalConfig: Config.GlobalConfig;
  readonly supportsEventEmitters = true;

  constructor(globalConfig: Config.GlobalConfig) {
    this.#globalConfig = globalConfig;
    this.#maxConcurrency = globalConfig.maxWorkers;
  }

  async runTests(
    tests: Array<Test>,
    watcher: TestWatcher,
    options: TestRunnerOptions,
  ): Promise<void> {
    expect(this.#globalConfig).type.toBe<Config.GlobalConfig>();
    expect(this.#maxConcurrency).type.toBe<number>();

    return;
  }

  on<Name extends keyof TestEvents>(
    eventName: string,
    listener: (eventData: TestEvents[Name]) => void | Promise<void>,
  ): UnsubscribeFn {
    return () => {};
  }
}

expect<EmittingTestRunnerInterface>().type.toBeAssignableFrom(
  new CustomEmittingRunner(globalConfig),
);

// TestFileOptions

expect<Test['options']>().type.toBe<TestFileOptions | undefined>();
expect<TestFileOptions['testNamePattern']>().type.toBe<string | undefined>();
expect<TestFileOptions>().type.toBeAssignableFrom({fix: true});
expect<TestFileOptions>().type.not.toBeAssignableFrom({testNamePattern: /a/});

// TestRunnerContext

expect<TestRunnerContext['runOptions']>().type.toBe<
  Record<string, unknown> | undefined
>();

// RunnerOperations

class RunnerWithOperation extends CallbackRunner {
  override readonly operations = {
    list: async (tests: Array<Test>) => tests.map(test => test.path),
  };
}

expect<CallbackTestRunnerInterface>().type.toBeAssignableFrom(
  new RunnerWithOperation(globalConfig, runnerContext),
);
expect<RunnerOperations>().type.not.toBeAssignableFrom({list: true});
expect(callbackRunner.operations).type.toBe<RunnerOperations | undefined>();
expect(emittingRunner.operations).type.toBe<RunnerOperations | undefined>();
expect(callbackRunner.operations?.list).type.toBe<
  RunnerOperation | undefined
>();

// TestEvents

expect<TestEvents['test-case-start']>().type.toBeAssignableFrom<
  [string, Circus.TestCaseStartInfo]
>();
expect<TestEvents['test-case-start']>().type.toBeAssignableFrom<
  [string, Circus.TestCaseStartInfo, Test]
>();
expect<TestEvents['test-case-result']>().type.toBeAssignableFrom<
  [string, TestCaseResult]
>();
expect<TestEvents['test-case-result']>().type.toBeAssignableFrom<
  [string, TestCaseResult, Test]
>();
