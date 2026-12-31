/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 */

import type {TestContext} from '@jest/test-result';
import {makeGlobalConfig, makeProjectConfig} from '@jest/test-utils';
import {TestWatcher} from 'jest-watcher';
import {Worker} from 'jest-worker';
import TestRunner from '../index';
import runTest from '../runTest';

let mockWorkerFarm;

jest.mock('jest-worker', () => ({
  Worker: jest.fn(
    worker =>
      (mockWorkerFarm = {
        end: jest.fn().mockResolvedValue({forceExited: false}),
        getStderr: jest.fn(),
        getStdout: jest.fn(),
        worker: jest.fn((data, callback) => require(worker)(data, callback)),
      }),
  ),
}));

jest.mock('../testWorker', () => {});
jest.mock('../runTest', () => ({
  __esModule: true,
  default: jest.fn(async () => ({})),
}));

test('injects the serializable module map into each worker in watch mode', async () => {
  const globalConfig = makeGlobalConfig({maxWorkers: 2, watch: true});
  const config = makeProjectConfig({rootDir: '/path/'});
  const runContext = {};
  const mockTestContext = {
    config,
    moduleMap: {toJSON: jest.fn()},
  } as unknown as TestContext;

  await new TestRunner(globalConfig, runContext).runTests(
    [
      {context: mockTestContext, path: './file.test.js'},
      {context: mockTestContext, path: './file2.test.js'},
    ],
    new TestWatcher({isWatchMode: globalConfig.watch}),
    {serial: false},
  );

  expect(mockWorkerFarm.worker).toHaveBeenCalledTimes(2);

  expect(mockWorkerFarm.worker).toHaveBeenNthCalledWith(1, {
    config,
    context: runContext,
    globalConfig,
    path: './file.test.js',
  });

  expect(mockWorkerFarm.worker).toHaveBeenNthCalledWith(2, {
    config,
    context: runContext,
    globalConfig,
    path: './file2.test.js',
  });
});

test.each([
  {expected: 1, maxWorkers: 8, testCount: 1},
  {expected: 2, maxWorkers: 8, testCount: 2},
  // Guards against using only the number of tests.
  {expected: 2, maxWorkers: 2, testCount: 3},
])(
  'starts $expected workers for $testCount tests with $maxWorkers `maxWorkers`',
  async ({expected, maxWorkers, testCount}) => {
    const globalConfig = makeGlobalConfig({maxWorkers});
    const context = {
      config: makeProjectConfig({rootDir: '/path/'}),
      moduleMap: {toJSON: jest.fn()},
    } as unknown as TestContext;

    await new TestRunner(globalConfig, {}).runTests(
      Array.from({length: testCount}, (_, index) => ({
        context,
        path: `./file${index}.test.js`,
      })),
      new TestWatcher({isWatchMode: false}),
      {serial: false},
    );

    expect(Worker).toHaveBeenLastCalledWith(
      expect.any(String),
      expect.objectContaining({numWorkers: expected}),
    );
  },
);

test('assign process.env.JEST_WORKER_ID = 1 when in runInBand mode', async () => {
  const globalConfig = makeGlobalConfig({maxWorkers: 1, watch: false});
  const config = makeProjectConfig({rootDir: '/path/'});
  const context = {config} as TestContext;

  await new TestRunner(globalConfig, {}).runTests(
    [{context, path: './file.test.js'}],
    new TestWatcher({isWatchMode: globalConfig.watch}),
    {serial: true},
  );

  expect(process.env.JEST_WORKER_ID).toBe('1');
});

describe('functions in `testEnvironmentOptions`', () => {
  const runWith = (
    testEnvironmentOptions: Record<string, unknown>,
    {serial = false, workerThreads = false} = {},
  ) => {
    const context = {
      config: makeProjectConfig({testEnvironmentOptions}),
      moduleMap: {toJSON: jest.fn()},
    } as unknown as TestContext;
    return new TestRunner(
      {...makeGlobalConfig({maxWorkers: 2}), workerThreads},
      {},
    ).runTests(
      [{context, path: './file.test.js'}],
      new TestWatcher({isWatchMode: false}),
      {serial},
    );
  };

  beforeEach(() => {
    jest.mocked(Worker).mockClear();
    jest.mocked(runTest).mockClear();
  });

  test.each([
    [{hook() {}}, 'testEnvironmentOptions.hook'],
    [{hooks: {check: () => 42}}, 'testEnvironmentOptions.hooks.check'],
    [{hooks: ['a', () => 42]}, 'testEnvironmentOptions.hooks.1'],
    [
      {hooks: Object.assign(Object.create(null), {check: () => 42})},
      'testEnvironmentOptions.hooks.check',
    ],
  ])('throws for %p before it starts workers', async (options, name) => {
    await expect(runWith(options)).rejects.toThrow(
      `The \`${name}\` option is a function, which can't be sent to a worker.`,
    );
    expect(Worker).not.toHaveBeenCalled();
  });

  test('passes them to the test with `runInBand`', async () => {
    await runWith(
      {check: () => 42, hooks: [() => 'in an array']},
      {serial: true},
    );

    expect(Worker).not.toHaveBeenCalled();
    expect(runTest).toHaveBeenCalledTimes(1);
    const {testEnvironmentOptions} = jest.mocked(runTest).mock.calls[0][2];
    const {check, hooks} = testEnvironmentOptions as {
      check: () => number;
      hooks: Array<() => string>;
    };
    expect(check()).toBe(42);
    expect(hooks[0]()).toBe('in an array');
  });

  test('accepts other values', async () => {
    class Jar {
      check = () => 42;
    }
    const cyclic: Record<string, unknown> = {url: 'http://localhost'};
    cyclic.self = cyclic;

    await runWith({cyclic, jar: new Jar(), list: [1, null, undefined]});

    expect(Worker).toHaveBeenCalledTimes(1);
  });

  test('accepts an object that has its own JSON', async () => {
    const toJSON = jest.fn();

    await runWith({hooks: {check: () => 42, toJSON}});

    expect(toJSON).not.toHaveBeenCalled();
    expect(Worker).toHaveBeenCalledTimes(1);
  });

  test('throws for an object that has its own JSON with worker threads', async () => {
    await expect(
      runWith(
        {hooks: {check: () => 42, toJSON: () => ({})}},
        {workerThreads: true},
      ),
    ).rejects.toThrow(
      "The `testEnvironmentOptions.hooks.check` option is a function, which can't be sent to a worker.",
    );
    expect(Worker).not.toHaveBeenCalled();
  });

  test('accepts hidden functions and does not run getters', async () => {
    const getter = jest.fn();
    const hooks = Object.defineProperty({}, 'hidden', {value: () => 42});
    Object.defineProperty(hooks, 'check', {enumerable: true, get: getter});

    await runWith({hooks});

    expect(getter).not.toHaveBeenCalled();
    expect(Worker).toHaveBeenCalledTimes(1);
  });
});
