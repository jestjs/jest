/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {stripVTControlCharacters as stripAnsi} from 'node:util';
import exit from 'exit-x';
import type {AggregatedResult} from '@jest/test-result';
import type {Config} from '@jest/types';
import readResultsAndExit from '../readResultsAndExit';

jest.mock('exit-x', () => jest.fn());

const originalExitCode = process.exitCode;
let exitListeners: Array<NodeJS.ExitListener>;
let warn: jest.SpiedFunction<typeof console.warn>;

function finishRun({
  success = true,
  ownsProcess = true,
  ...config
}: Partial<Config.GlobalConfig> & {
  success?: boolean;
  ownsProcess?: boolean;
} = {}) {
  readResultsAndExit(
    {success} as AggregatedResult,
    {
      detectOpenHandles: false,
      forceExit: false,
      openHandlesTimeout: 1000,
      testFailureExitCode: 7,
      ...config,
    } as Config.GlobalConfig,
    ownsProcess,
  );
}

const warnings = () =>
  warn.mock.calls.map(([message]) => stripAnsi(String(message)));

beforeEach(() => {
  jest.useFakeTimers();
  jest.mocked(exit).mockClear();
  process.exitCode = undefined;
  exitListeners = process.listeners('exit');
  warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  for (const listener of process.listeners('exit')) {
    if (!exitListeners.includes(listener)) {
      process.removeListener('exit', listener);
    }
  }
  process.exitCode = originalExitCode;
  jest.restoreAllMocks();
  jest.useRealTimers();
});

test('exits when the process is still running 10 seconds after the warning', () => {
  finishRun();

  jest.advanceTimersByTime(10_999);
  expect(exit).not.toHaveBeenCalled();
  expect(warnings()).toHaveLength(1);
  expect(warnings()[0]).toContain('Jest did not exit one second after');

  jest.advanceTimersByTime(1);
  expect(exit).toHaveBeenCalledWith(0);
  expect(warnings()[1]).toContain(
    'Jest is exiting with code 0 because the process was still running 10 seconds later.',
  );
});

test('counts from a custom openHandlesTimeout', () => {
  finishRun({openHandlesTimeout: 20_000});

  jest.advanceTimersByTime(29_999);
  expect(exit).not.toHaveBeenCalled();
  expect(warnings()[0]).toContain('Jest did not exit 20 seconds after');

  jest.advanceTimersByTime(1);
  expect(exit).toHaveBeenCalledWith(0);
});

test('exits with testFailureExitCode after a failed run', () => {
  finishRun({success: false});
  process.exitCode = 1;

  jest.advanceTimersByTime(11_000);
  expect(exit).toHaveBeenCalledWith(7);
});

test('keeps an exit code that was set after the run', () => {
  finishRun();
  process.exitCode = 1;

  jest.advanceTimersByTime(11_000);
  expect(exit).toHaveBeenCalledWith(1);
  expect(warnings()[1]).toContain('Jest is exiting with code 1');
});

test('does not keep the process alive itself', () => {
  jest.useRealTimers();
  const timers = jest.spyOn(globalThis, 'setTimeout');
  finishRun({openHandlesTimeout: 1});

  const [warnCallback] = timers.mock.calls[0];
  warnCallback();

  expect(timers).toHaveBeenCalledTimes(2);
  for (const {value} of timers.mock.results) {
    const timer = value as NodeJS.Timeout;
    clearTimeout(timer);
    expect(timer.hasRef()).toBe(false);
  }
});

test.each([{openHandlesTimeout: 0}, {detectOpenHandles: true}])(
  'keeps waiting with %o',
  config => {
    finishRun(config);

    jest.runAllTimers();
    expect(exit).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  },
);

test('only warns when a caller owns the process', () => {
  finishRun({ownsProcess: false});

  jest.runAllTimers();
  expect(warnings()).toHaveLength(1);
  expect(exit).not.toHaveBeenCalled();
});

test('exits right away with forceExit', () => {
  finishRun({forceExit: true, success: false});

  expect(exit).toHaveBeenCalledWith(7);
  expect(warnings()[0]).toContain('Force exiting Jest');
  expect(jest.getTimerCount()).toBe(0);
});

test('sets the exit code of a failed run when the process exits', () => {
  finishRun({success: false});
  const listener = process.listeners('exit').at(-1)!;
  listener(0);

  expect(process.exitCode).toBe(7);
});
