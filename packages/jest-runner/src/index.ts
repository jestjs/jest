/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import chalk from 'chalk';
import Emittery from 'emittery';
import pLimit from 'p-limit';
import {
  type SerializableError,
  type Test,
  type TestEvents,
  type TestResult,
  copyAssertionResult,
} from '@jest/test-result';
import type {Config} from '@jest/types';
import {deepCyclicCopy} from 'jest-util';
import type {TestWatcher} from 'jest-watcher';
import {
  type JestWorkerFarm,
  type PromiseWithCustomMessage,
  Worker,
} from 'jest-worker';
import runTest from './runTest';
import type {SerializableResolver} from './testWorker';
import {
  EmittingTestRunner,
  type TestRunnerOptions,
  type UnsubscribeFn,
} from './types';
import {
  unpackFailureDetails,
  unpackNestedErrors,
  unpackTestResult,
} from './workerMessages';

export type {Test, TestEvents, TestFileOptions} from '@jest/test-result';
export type {Config} from '@jest/types';
export type {TestWatcher} from 'jest-watcher';
export {CallbackTestRunner, EmittingTestRunner} from './types';
export type {
  CallbackTestRunnerInterface,
  EmittingTestRunnerInterface,
  OnTestFailure,
  OnTestStart,
  OnTestSuccess,
  RunnerOperation,
  RunnerOperations,
  TestRunnerContext,
  TestRunnerOptions,
  JestTestRunner,
  UnsubscribeFn,
} from './types';

type TestWorker = typeof import('./testWorker');

const isObjectOrArray = (value: unknown): value is object => {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const prototype = Object.getPrototypeOf(value);
  // The config can come from another realm.
  return (
    Array.isArray(value) ||
    prototype === null ||
    Object.getPrototypeOf(prototype) === null
  );
};

/** Returns the path of the first function in the options. */
const findFunction = (
  value: unknown,
  path: string,
  workerThreads: boolean | undefined,
  seen = new Set<unknown>(),
): string | undefined => {
  if (typeof value === 'function') {
    return path;
  }
  if (!isObjectOrArray(value) || seen.has(value)) {
    return undefined;
  }
  seen.add(value);
  // Doesn't run getters, which could return another value the next time.
  const properties: Record<string, PropertyDescriptor> =
    Object.getOwnPropertyDescriptors(value);
  if (!workerThreads && typeof properties.toJSON?.value === 'function') {
    // The object decides itself what a child process gets. Threads don't use
    // JSON.
    return undefined;
  }
  for (const [key, {enumerable, value: child}] of Object.entries(properties)) {
    const found =
      enumerable && findFunction(child, `${path}.${key}`, workerThreads, seen);
    if (found) {
      return found;
    }
  }
  return undefined;
};

// Workers get the config as a message, which can't contain functions. The test
// environment would get `undefined` instead, or `null` in an array.
const ensureOptionsCanBeSent = (
  {testEnvironmentOptions}: Test['context']['config'],
  workerThreads: boolean | undefined,
) => {
  const path = findFunction(
    testEnvironmentOptions,
    'testEnvironmentOptions',
    workerThreads,
  );
  if (path) {
    throw new Error(
      `The \`${path}\` option is a function, which can't be sent to a worker. ` +
        'Move it to a module, for example a custom `testEnvironment`, or run Jest with `--runInBand`.',
    );
  }
};

// A worker that dies can't say which test it was running.
const addRunningTests = (error: unknown, tests: Map<string, number>) => {
  if (tests.size > 0 && error instanceof Error) {
    // Node creates the stack, with the message, when it's first read.
    const {message, stack} = error;
    error.message = `${message}\n\nRunning when this happened:\n${tests
      .keys()
      .map(test => `  ${test}`)
      .toArray()
      .join('\n')}`;
    // `Error.prepareStackTrace` can return any value. Without a stack, Jest
    // prints the message.
    error.stack =
      typeof stack === 'string'
        ? stack.replace(message, () => error.message)
        : '';
  }
  return error;
};

// `process.exit()` in a test that runs in band ends the whole run, before the
// remaining tests and the reporters, so it must not look like a passing run.
const failOnExit = (code: number) => {
  if (code === 0) {
    process.exitCode = 1;
  }
};

export default class TestRunner extends EmittingTestRunner {
  readonly #eventEmitter = new Emittery<TestEvents>();

  async runTests(
    tests: Array<Test>,
    watcher: TestWatcher,
    options: TestRunnerOptions,
  ): Promise<void> {
    return options.serial
      ? this.#createInBandTestRun(tests, watcher)
      : this.#createParallelTestRun(tests, watcher);
  }

  async #createInBandTestRun(tests: Array<Test>, watcher: TestWatcher) {
    process.env.JEST_WORKER_ID = '1';

    // `p-limit` ends async stack traces. Without it, the stack of an error in a
    // test file includes the callers of this method, unlike in a worker.
    const mutex = pLimit(1);
    for (const test of tests) {
      let result: TestResult;
      try {
        if (watcher.isInterrupted()) {
          throw new CancelRun();
        }

        await this.#eventEmitter.emit('test-file-start', [test]);

        const globalConfig = this.#globalConfigFor(test);

        // In watch mode, the user can quit while tests are running.
        if (!this._globalConfig.watch && !this._globalConfig.watchAll) {
          process.on('exit', failOnExit);
        }

        // Not longer than the test file, because `--bail` ends the
        // process after it with the configured exit code.
        result = await mutex(() =>
          runTest(
            test.path,
            globalConfig,
            test.context.config,
            test.context.resolver,
            this._context,
            (eventName, args) => this.#sendMessageToJest(test, eventName, args),
          ).finally(() => process.off('exit', failOnExit)),
        );
      } catch (error: any) {
        await this.#eventEmitter.emit('test-file-failure', [test, error]);
        continue;
      }
      await this.#eventEmitter.emit('test-file-success', [test, result]);
    }
  }

  async #createParallelTestRun(tests: Array<Test>, watcher: TestWatcher) {
    const resolvers = new Map<string, SerializableResolver>();
    for (const test of tests) {
      if (resolvers.has(test.context.config.id)) {
        continue;
      }

      ensureOptionsCanBeSent(
        test.context.config,
        this._globalConfig.workerThreads,
      );
      resolvers.set(test.context.config.id, {
        config: test.context.config,
        serializableModuleMap: test.context.moduleMap.toJSON(),
      });
    }

    const worker = new Worker(require.resolve('./testWorker'), {
      enableWorkerThreads: this._globalConfig.workerThreads,
      exposedMethods: ['worker'],
      forkOptions: {serialization: 'json', stdio: 'pipe'},
      // The workerIdleMemoryLimit should've been converted to a number during
      // the normalization phase.
      idleMemoryLimit:
        typeof this._globalConfig.workerIdleMemoryLimit === 'number'
          ? this._globalConfig.workerIdleMemoryLimit
          : undefined,
      maxRetries: 3,
      numWorkers: Math.min(this._globalConfig.maxWorkers, tests.length),
      setupArgs: [{serializableResolvers: resolvers.values().toArray()}],
      workerGracefulExitTimeout: this._globalConfig.workerGracefulExitTimeout,
    }) as JestWorkerFarm<TestWorker>;

    if (worker.getStdout()) worker.getStdout().pipe(process.stdout);
    if (worker.getStderr()) worker.getStderr().pipe(process.stderr);

    const mutex = pLimit(this._globalConfig.maxWorkers);
    let hasListenerFailed = false;

    // Send test suites to workers continuously instead of all at once to track
    // the start time of individual tests.
    const runTestInWorker = async (test: Test) => {
      const run = async () => {
        if (watcher.isInterrupted()) {
          throw new CancelRun();
        }

        await this.#eventEmitter.emit('test-file-start', [test]);
        if (watcher.isInterrupted()) {
          throw new CancelRun();
        }

        // How many tests with each name are running, since names can repeat.
        const runningTests = new Map<string, number>();
        const promise = worker.worker({
          config: test.context.config,
          context: {
            changedFiles: this._context.changedFiles && [
              ...this._context.changedFiles,
            ],
            sourcesRelatedToTestsInChangedFiles: this._context
              .sourcesRelatedToTestsInChangedFiles && [
              ...this._context.sourcesRelatedToTestsInChangedFiles,
            ],
          },
          globalConfig: this.#globalConfigFor(test),
          path: test.path,
        }) as PromiseWithCustomMessage<TestResult>;

        if (promise.UNSTABLE_onCustomMessage) {
          // TODO: Get appropriate type for `onCustomMessage`
          promise.UNSTABLE_onCustomMessage(([event, payload]: any) => {
            if (event === 'worker-start') {
              // After a crash, another worker runs the file from the start.
              runningTests.clear();
              return;
            }
            if (event === 'test-case-start') {
              const {fullName} = payload[1];
              runningTests.set(fullName, (runningTests.get(fullName) ?? 0) + 1);
            } else if (event === 'test-case-result') {
              const [testPath, result] = payload;
              const count = runningTests.get(result.fullName) ?? 0;
              if (count > 1) {
                runningTests.set(result.fullName, count - 1);
              } else {
                runningTests.delete(result.fullName);
              }
              return this.#eventEmitter.emit(event, [
                testPath,
                unpackFailureDetails(result),
                test,
              ]);
            }
            if (event === 'test-case-start') {
              const [testPath, testCaseStartInfo] = payload;
              return this.#eventEmitter.emit(event, [
                testPath,
                testCaseStartInfo,
                test,
              ]);
            }
            return this.#eventEmitter.emit(event, payload);
          });
        }

        return promise.catch(error => {
          throw addRunningTests(error, runningTests);
        });
      };

      const onSuccess = (result: TestResult) =>
        this.#eventEmitter.emit('test-file-success', [
          test,
          unpackTestResult(result),
        ]);
      const onFailure = async (error: SerializableError) => {
        // The workers have ended, so a file that was about to start can't run.
        if (hasListenerFailed) {
          return;
        }
        await this.#eventEmitter.emit('test-file-failure', [
          test,
          unpackNestedErrors(error),
        ]);
      };

      if (!this._globalConfig.bail) {
        return mutex(run).then(onSuccess, onFailure);
      }

      // Only failing results can trigger bail. For other results, return the
      // report in an object so the slot is free while reporters finish.
      const {report} = await mutex(() =>
        run().then(
          async result => {
            const report = onSuccess(result);
            if (result.numFailingTests > 0) {
              await report;
            }
            return {report};
          },
          error => ({report: onFailure(error)}),
        ),
      );
      return report;
    };

    const cleanup = async () => {
      const {forceExited} = await worker.end();
      // A test can outlive the shutdown timeout on bail. In watch mode an
      // interruption can also come from the user, so keep the usual warning.
      const bailed =
        this._globalConfig.bail &&
        watcher.isInterrupted() &&
        !watcher.isWatchMode();
      if (forceExited && !bailed && !hasListenerFailed) {
        console.error(
          chalk.yellow(
            'A worker process has failed to exit gracefully and has been force exited. ' +
              'This is likely caused by tests leaking due to improper teardown. ' +
              'Try running with --detectOpenHandles to find leaks. ' +
              'Active timers can also cause this, ensure that .unref() was called on them.',
          ),
        );
      }
    };

    const interrupt = Promise.withResolvers<void>();
    const runAllTests = Promise.all(tests.map(runTestInWorker));
    const finished = Promise.race([runAllTests, interrupt.promise]).then(
      cleanup,
      async error => {
        hasListenerFailed = true;
        mutex.clearQueue();
        await cleanup();
        throw error;
      },
    );
    const unsubscribe = watcher.on('change', async state => {
      if (!state.interrupted) {
        return;
      }
      mutex.clearQueue();
      interrupt.resolve();
      // The scheduler awaits the interruption before starting coverage workers.
      if (this._globalConfig.bail && !watcher.isWatchMode()) {
        // The caller of `runTests` gets the error.
        await Promise.allSettled([finished]);
      }
    });

    return finished.finally(unsubscribe);
  }

  on<Name extends keyof TestEvents>(
    eventName: Name,
    listener: (eventData: TestEvents[Name]) => void | Promise<void>,
  ): UnsubscribeFn {
    return this.#eventEmitter.on(eventName, listener);
  }

  #globalConfigFor({options}: Test): Config.GlobalConfig {
    if (options?.testNamePattern === undefined) {
      return this._globalConfig;
    }
    // A child process would get a regular expression as an empty object.
    if (typeof options.testNamePattern !== 'string') {
      throw new TypeError(
        'The `testNamePattern` in the `options` of a test must be a string.',
      );
    }
    return Object.freeze({
      ...this._globalConfig,
      testNamePattern: options.testNamePattern,
    });
  }

  async #sendMessageToJest(
    test: Test,
    eventName: keyof TestEvents,
    args: TestEvents[keyof TestEvents],
  ): Promise<void> {
    if (eventName === 'test-case-result') {
      const [testPath, result] = args as TestEvents['test-case-result'];
      await this.#eventEmitter.emit('test-case-result', [
        testPath,
        copyAssertionResult(result),
        test,
      ]);
      return;
    }
    if (eventName === 'test-case-start') {
      const [testPath, testCaseStartInfo] =
        args as TestEvents['test-case-start'];
      await this.#eventEmitter.emit('test-case-start', [
        testPath,
        deepCyclicCopy(testCaseStartInfo, {keepPrototype: false}),
        test,
      ]);
      return;
    }
    await this.#eventEmitter.emit(
      eventName,
      // `deepCyclicCopy` used here to avoid mem-leak
      deepCyclicCopy(args as TestEvents[typeof eventName], {
        keepPrototype: false,
      }),
    );
  }
}

class CancelRun extends Error {
  constructor(message?: string) {
    super(message);
    this.name = 'CancelRun';
  }
}
