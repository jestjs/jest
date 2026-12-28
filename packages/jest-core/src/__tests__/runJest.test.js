/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {TestPathPatterns} from '@jest/pattern';
import runJest from '../runJest';

jest.mock('@jest/console');

const processErrWriteFn = process.stderr.write;
describe('runJest', () => {
  let stderrSpy;
  beforeEach(async () => {
    process.exit = jest.fn();
    process.stderr.write = jest.fn();
    process.stderr.write.mockReset();
    stderrSpy = jest.spyOn(process.stderr, 'write');

    await runJest({
      changedFilesPromise: Promise.resolve({repos: {git: {size: 0}}}),
      contexts: [],
      globalConfig: {
        rootDir: '',
        testPathPatterns: new TestPathPatterns([]),
        testSequencer: require.resolve('@jest/test-sequencer'),
        watch: true,
      },
      onComplete: () => null,
      outputStream: {},
      startRun: {},
      testWatcher: {isInterrupted: () => true},
    });
  });

  afterEach(() => {
    process.stderr.write = processErrWriteFn;
  });

  test('when watch is set then exit process', () => {
    expect(process.exit).toHaveBeenCalledWith(1);
  });

  test('when watch is set then an error message is printed', () => {
    expect(stderrSpy).toHaveBeenCalled();
  });
});

describe('runJest with json', () => {
  const run = (globalConfig, onComplete) =>
    runJest({
      contexts: [],
      globalConfig: {
        collectTests: true,
        rootDir: '',
        testPathPatterns: new TestPathPatterns([]),
        testSequencer: require.resolve('@jest/test-sequencer'),
        ...globalConfig,
      },
      onComplete,
      outputStream: {write: jest.fn()},
      startRun: jest.fn(),
      testWatcher: {isInterrupted: () => false},
    });
  let stderrWrite;
  let stdoutWrite;

  beforeEach(() => {
    jest.spyOn(console, 'log').mockImplementation(() => {});
    stderrWrite = jest
      .spyOn(process.stderr, 'write')
      .mockImplementation(() => false);
    stdoutWrite = jest
      .spyOn(process.stdout, 'write')
      .mockImplementation(() => false);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('sends other output to stderr until the run ends', async () => {
    const {write} = process.stdout;
    let result;

    await run({json: true}, () => {
      result = process.stdout.write('text');
    });

    expect(stderrWrite).toHaveBeenCalledWith('text');
    expect(stdoutWrite).not.toHaveBeenCalled();
    // `false` would pause a stream that is piped to stdout.
    expect(result).toBe(true);
    expect(process.stdout.write).toBe(write);
  });

  test('restores stdout after an error', async () => {
    const {write} = process.stdout;

    await expect(
      run({json: true}, () => {
        throw new Error('failed');
      }),
    ).rejects.toThrow('failed');

    expect(process.stdout.write).toBe(write);
  });
});

describe('runJest with collectTests', () => {
  test('handles no tests found', async () => {
    const onComplete = jest.fn();
    const consoleSpy = jest.spyOn(console, 'log').mockImplementation(() => {});

    await runJest({
      contexts: [],
      globalConfig: {
        collectTests: true,
        rootDir: '',
        testPathPatterns: new TestPathPatterns([]),
        testSequencer: require.resolve('@jest/test-sequencer'),
      },
      onComplete,
      outputStream: {write: jest.fn()},
      startRun: jest.fn(),
      testWatcher: {isInterrupted: () => false},
    });

    expect(consoleSpy).toHaveBeenCalledWith('No tests found.');
    expect(onComplete).toHaveBeenCalledWith(
      expect.objectContaining({numTotalTests: 0}),
    );
    consoleSpy.mockRestore();
  });
});
