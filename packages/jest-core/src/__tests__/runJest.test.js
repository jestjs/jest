/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import exit from 'exit-x';
import {TestPathPatterns} from '@jest/pattern';
import runJest from '../runJest';

jest.mock('@jest/console');
jest.mock('exit-x', () => ({__esModule: true, default: jest.fn()}));

describe('runJest', () => {
  let stderrSpy;
  beforeEach(async () => {
    exit.mockClear();
    stderrSpy = jest.spyOn(process.stderr, 'write').mockReturnValue(true);

    await runJest({
      changedFilesPromise: Promise.resolve({repos: {git: {size: 0}}}),
      contexts: [],
      globalConfig: {
        passWithNoTests: true,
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
    stderrSpy.mockRestore();
  });

  test('requests exit code 1 without a repository in watch mode', () => {
    expect(exit).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledWith(1);
  });

  test('suggests --watchAll without a repository in watch mode', () => {
    expect(stderrSpy).toHaveBeenCalledWith(
      expect.stringContaining('--watchAll'),
    );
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
