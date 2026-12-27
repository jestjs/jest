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
  type Test,
  type TestEvents,
  type TestFileEvent,
  type TestResult,
  copyAssertionResult,
} from '@jest/test-result';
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

export type {Test, TestEvents} from '@jest/test-result';
export type {Config} from '@jest/types';
export type {TestWatcher} from 'jest-watcher';
export {CallbackTestRunner, EmittingTestRunner} from './types';
export type {
  CallbackTestRunnerInterface,
  EmittingTestRunnerInterface,
  OnTestFailure,
  OnTestStart,
  OnTestSuccess,
  TestRunnerContext,
  TestRunnerOptions,
  JestTestRunner,
  UnsubscribeFn,
} from './types';

type TestWorker = typeof import('./testWorker');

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
    const mutex = pLimit(1);
    return tests.reduce(
      (promise, test) =>
        mutex(() =>
          promise
            .then(async () => {
              if (watcher.isInterrupted()) {
                throw new CancelRun();
              }

              await this.#eventEmitter.emit('test-file-start', [test]);

              return runTest(
                test.path,
                this._globalConfig,
                test.context.config,
                test.context.resolver,
                this._context,
                this.#sendMessageToJest,
              );
            })
            .then(
              result =>
                this.#eventEmitter.emit('test-file-success', [test, result]),
              error =>
                this.#eventEmitter.emit('test-file-failure', [test, error]),
            ),
        ),
      Promise.resolve(),
    );
  }

  async #createParallelTestRun(tests: Array<Test>, watcher: TestWatcher) {
    const resolvers = new Map<string, SerializableResolver>();
    for (const test of tests) {
      if (!resolvers.has(test.context.config.id)) {
        resolvers.set(test.context.config.id, {
          config: test.context.config,
          serializableModuleMap: test.context.moduleMap.toJSON(),
        });
      }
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

    // Send test suites to workers continuously instead of all at once to track
    // the start time of individual tests.
    const runTestInWorker = (test: Test) => {
      const run = async () => {
        if (watcher.isInterrupted()) {
          throw new CancelRun();
        }

        await this.#eventEmitter.emit('test-file-start', [test]);
        if (watcher.isInterrupted()) {
          throw new CancelRun();
        }

        const promise = worker.worker({
          config: test.context.config,
          context: {
            ...this._context,
            changedFiles: this._context.changedFiles && [
              ...this._context.changedFiles,
            ],
            sourcesRelatedToTestsInChangedFiles: this._context
              .sourcesRelatedToTestsInChangedFiles && [
              ...this._context.sourcesRelatedToTestsInChangedFiles,
            ],
          },
          globalConfig: this._globalConfig,
          path: test.path,
        }) as PromiseWithCustomMessage<TestResult>;

        if (promise.UNSTABLE_onCustomMessage) {
          // TODO: Get appropriate type for `onCustomMessage`
          promise.UNSTABLE_onCustomMessage(([event, payload]: any) => {
            if (event === 'test-case-result') {
              const [testPath, result] = payload;
              return this.#eventEmitter.emit(event, [
                testPath,
                unpackFailureDetails(result),
              ]);
            }
            return this.#eventEmitter.emit(event, payload);
          });
        }

        return promise;
      };

      const report = (result: Promise<TestResult>) =>
        result.then(
          value =>
            this.#eventEmitter.emit('test-file-success', [
              test,
              unpackTestResult(value),
            ]),
          error =>
            this.#eventEmitter.emit('test-file-failure', [
              test,
              unpackNestedErrors(error),
            ]),
        );

      // With bail, let the scheduler interrupt the run before reusing this slot.
      return this._globalConfig.bail
        ? mutex(() => report(run()))
        : report(mutex(run));
    };

    const onInterrupt = new Promise((_resolve, reject) => {
      watcher.on('change', state => {
        if (!state.interrupted) {
          return;
        }
        mutex.clearQueue();
        reject(new CancelRun());
      });
    });

    const runAllTests = Promise.all(tests.map(runTestInWorker));

    const cleanup = async () => {
      const {forceExited} = await worker.end();
      // A test can outlive the shutdown timeout on bail. In watch mode an
      // interruption can also come from the user, so keep the usual warning.
      const bailed =
        this._globalConfig.bail &&
        watcher.isInterrupted() &&
        !watcher.isWatchMode();
      if (forceExited && !bailed) {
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

    return Promise.race([runAllTests, onInterrupt]).then(cleanup, cleanup);
  }

  on<Name extends keyof TestEvents>(
    eventName: Name,
    listener: (eventData: TestEvents[Name]) => void | Promise<void>,
  ): UnsubscribeFn {
    return this.#eventEmitter.on(eventName, listener);
  }

  #sendMessageToJest: TestFileEvent = async (eventName, args) => {
    if (eventName === 'test-case-result') {
      const [testPath, result] = args as TestEvents['test-case-result'];
      await this.#eventEmitter.emit('test-case-result', [
        testPath,
        copyAssertionResult(result),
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
  };
}

class CancelRun extends Error {
  constructor(message?: string) {
    super(message);
    this.name = 'CancelRun';
  }
}
