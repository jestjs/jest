/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {WriteStream} from 'node:tty';
import {TestPathPatterns} from '@jest/pattern';
import {
  type AggregatedResult,
  type TestContext,
  makeEmptyAggregatedTestResult,
} from '@jest/test-result';
import {makeGlobalConfig, makeProjectConfig} from '@jest/test-utils';
import type {IHasteMap} from 'jest-haste-map';
import {JestHook} from 'jest-watcher';
import WatchLoop from '../WatchLoop';
import runJest from '../runJest';

jest.mock('../runJest');

type ChangeEvent = Parameters<Parameters<IHasteMap['on']>[1]>[0];
type RunJestOptions = Parameters<typeof runJest>[0];

describe('WatchLoop', () => {
  let changeListeners: Array<(event: ChangeEvent) => void>;
  let finishRun: () => void;
  let hooks: JestHook;
  let loop: WatchLoop;
  let onRunComplete: jest.Mock<() => void>;
  let write: jest.Mock<(text: string) => boolean>;

  const getRun = (index: number): RunJestOptions =>
    jest.mocked(runJest).mock.calls[index][0];

  const flush = () => new Promise(resolve => setImmediate(resolve));

  beforeEach(() => {
    jest.mocked(runJest).mockReset();
    jest.mocked(runJest).mockImplementation(async ({onComplete}) => {
      const run = Promise.withResolvers<void>();
      finishRun = run.resolve;
      await run.promise;
      const results: AggregatedResult = makeEmptyAggregatedTestResult();
      onComplete?.(results);
      return {kind: 'completed', results};
    });
    hooks = new JestHook();
    onRunComplete = jest.fn<() => void>();
    write = jest.fn<(text: string) => boolean>();
    loop = createLoop(1);
  });

  const createLoop = (projectCount: number) => {
    changeListeners = [];
    const createHasteMap = (): IHasteMap => ({
      build: jest.fn<IHasteMap['build']>(),
      end: jest.fn<IHasteMap['end']>(),
      on: (_eventType, handler) => {
        changeListeners.push(handler);
      },
    });
    const newLoop = new WatchLoop({
      contexts: Array.from(
        {length: projectCount},
        () => ({config: makeProjectConfig()}) as TestContext,
      ),
      getChangedFiles: () => undefined,
      globalConfig: makeGlobalConfig({
        coverageDirectory: '/coverage',
        testPathPatterns: new TestPathPatterns([]),
        watchAll: true,
      }),
      hasteMapInstances: Array.from({length: projectCount}, createHasteMap),
      hooks,
      onFileChange: jest.fn<() => void>(),
      onOutcome: () => Promise.resolve(),
      onRunComplete,
      outputStream: {write} as unknown as WriteStream,
    });
    newLoop.start();
    return newLoop;
  };

  const changeFile = () =>
    changeListeners[0]({
      eventsQueue: [{filePath: '/file.js', stat: undefined, type: 'change'}],
      hasteFS: {} as ChangeEvent['hasteFS'],
      moduleMap: {} as ChangeEvent['moduleMap'],
    });

  it('does not run by itself when it starts', () => {
    expect(runJest).not.toHaveBeenCalled();
    expect(loop.isRunning).toBe(false);
  });

  it('runs again on request, but not during a run', async () => {
    void loop.run();
    void loop.run();
    expect(runJest).toHaveBeenCalledTimes(1);
    finishRun();
    await flush();

    void loop.run();
    expect(runJest).toHaveBeenCalledTimes(2);
  });

  it('cancels the current run and can run again', async () => {
    void loop.run();
    loop.cancel();
    expect(getRun(0).testWatcher.isInterrupted()).toBe(true);
    finishRun();
    await flush();

    void loop.run();
    expect(getRun(1).testWatcher.isInterrupted()).toBe(false);
  });

  it('cancels the current run when it stops, and waits for its end', async () => {
    void loop.run();
    let isStopped = false;
    const stopped = loop.stop().then(() => {
      isStopped = true;
    });
    expect(getRun(0).testWatcher.isInterrupted()).toBe(true);
    await flush();
    expect(isStopped).toBe(false);

    finishRun();
    await stopped;
    expect(onRunComplete).toHaveBeenCalledTimes(1);
    expect(loop.isRunning).toBe(false);
  });

  it('starts no run after it stopped', async () => {
    await loop.stop();
    await loop.run();
    changeFile();
    await loop.updateConfigAndRun({testNamePattern: 'a'});
    expect(runJest).not.toHaveBeenCalled();
  });

  it('starts no run for a file that changed during the run that it stops', async () => {
    void loop.run();
    const stopped = loop.stop();
    changeFile();
    finishRun();
    await stopped;
    await flush();
    expect(runJest).toHaveBeenCalledTimes(1);
  });

  it('can start a run from a hook at the end of a run', async () => {
    let isFirstRun = true;
    hooks.getSubscriber().onTestRunComplete(() => {
      if (!isFirstRun) {
        return;
      }

      isFirstRun = false;
      void loop.run();
    });
    void loop.run();
    finishRun();
    await flush();

    expect(runJest).toHaveBeenCalledTimes(2);
  });

  it('cancels a run that a hook started when it stops', async () => {
    let isFirstRun = true;
    hooks.getSubscriber().onTestRunComplete(() => {
      if (!isFirstRun) {
        return;
      }

      isFirstRun = false;
      void loop.run();
    });
    void loop.run();
    finishRun();
    await flush();

    const stopped = loop.stop();
    expect(getRun(1).testWatcher.isInterrupted()).toBe(true);
    finishRun();
    await stopped;
  });

  it('starts no run when it stops while it waits for other projects', async () => {
    jest.useFakeTimers({doNotFake: ['nextTick', 'setImmediate']});
    try {
      loop = createLoop(2);
      changeFile();
      expect(jest.getTimerCount()).toBe(1);
      await loop.stop();
      expect(jest.getTimerCount()).toBe(0);
      jest.runAllTimers();
    } finally {
      jest.useRealTimers();
    }

    expect(runJest).not.toHaveBeenCalled();
  });

  it('does not ask for another run when it stops at the end of a run', async () => {
    let runCount = 0;
    hooks.getSubscriber().onTestRunComplete(() => {
      runCount++;
      if (runCount === 3) {
        void loop.stop();
      }
    });
    void loop.run();
    for (let i = 0; i < 3; i++) {
      changeFile();
      finishRun();
      await flush();
    }

    expect(runCount).toBe(3);
    expect(write).not.toHaveBeenCalledWith(
      expect.stringContaining('Files changed during the last run'),
    );
  });
});
