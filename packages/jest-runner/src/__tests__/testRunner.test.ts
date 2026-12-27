/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 */

import {type TestContext, createEmptyTestResult} from '@jest/test-result';
import {makeGlobalConfig, makeProjectConfig} from '@jest/test-utils';
import {TestWatcher} from 'jest-watcher';
import {Worker} from 'jest-worker';
import TestRunner from '../index';

const mockWorkerFarm = {
  end: jest.fn(() => Promise.resolve({forceExited: false})),
  getStderr: jest.fn(),
  getStdout: jest.fn(),
  worker: jest
    .fn<typeof import('../testWorker').worker>()
    .mockResolvedValue(createEmptyTestResult()),
};

jest.mock('jest-worker', () => ({
  Worker: jest.fn(() => mockWorkerFarm),
}));

beforeEach(() => {
  jest.clearAllMocks();
});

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

test('does not start a queued test when the scheduler bails', async () => {
  const globalConfig = makeGlobalConfig({bail: 1, maxWorkers: 2});
  const context = {
    config: makeProjectConfig({rootDir: '/path/'}),
    moduleMap: {toJSON: jest.fn()},
  } as unknown as TestContext;
  const watcher = new TestWatcher({isWatchMode: false});
  const runner = new TestRunner(globalConfig, {});
  mockWorkerFarm.worker.mockResolvedValueOnce({
    ...createEmptyTestResult(),
    numFailingTests: 1,
  });
  const started: Array<string> = [];
  runner.on('test-file-start', async ([test]) => {
    started.push(test.path);
    if (test.path === 'second') {
      // The scheduler can bail while a start reporter is still running.
      await watcher.once('change');
    }
  });
  runner.on('test-file-success', async ([, result]) => {
    if (result.numFailingTests > 0) {
      await watcher.setState({interrupted: true});
    }
  });

  await runner.runTests(
    ['first', 'second', 'queued'].map(path => ({context, path})),
    watcher,
    {serial: false},
  );

  expect(started).toEqual(['first', 'second']);
  expect(mockWorkerFarm.worker).toHaveBeenCalledTimes(1);
  expect(mockWorkerFarm.end).toHaveBeenCalledTimes(1);
});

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
