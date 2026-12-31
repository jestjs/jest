/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {tmpdir} from 'node:os';
import * as path from 'node:path';
import exit from 'exit-x';
import * as fs from 'graceful-fs';
import {TestPathPatterns} from '@jest/pattern';
import {hasBailed} from '../TestScheduler';
import runJest from '../runJest';

jest.mock('@jest/console');
jest.mock('exit-x', () => ({__esModule: true, default: jest.fn()}));
jest.mock('../TestScheduler', () => ({
  ...jest.requireActual('../TestScheduler'),
  hasBailed: jest.fn(() => false),
}));
jest.mock(
  'test-results-processor',
  () => async results => ({...results, processed: true}),
  {virtual: true},
);
jest.mock('replacing-results-processor', () => () => ({replaced: true}), {
  virtual: true,
});
jest.mock(
  'context-reporter',
  () =>
    class ContextReporter {
      constructor(_globalConfig, {onContext}, context) {
        onContext(context);
      }
    },
  {virtual: true},
);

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
  const collect = (onComplete, globalConfig) =>
    runJest({
      contexts: [],
      globalConfig: {
        collectTests: true,
        rootDir: '',
        testPathPatterns: new TestPathPatterns([]),
        testResultsProcessor: 'test-results-processor',
        testSequencer: require.resolve('@jest/test-sequencer'),
        ...globalConfig,
      },
      onComplete,
      outputStream: {write: jest.fn()},
      startRun: jest.fn(),
      testWatcher: {isInterrupted: () => false},
    });

  test('processes empty results without JSON', async () => {
    const onComplete = jest.fn();
    const consoleSpy = jest.spyOn(console, 'log').mockImplementation(() => {});

    try {
      await collect(onComplete);

      expect(consoleSpy).toHaveBeenCalledWith('No tests found.');
      expect(onComplete).toHaveBeenCalledTimes(1);
      expect(onComplete).toHaveBeenCalledWith(
        expect.objectContaining({numTotalTests: 0, processed: true}),
      );
    } finally {
      consoleSpy.mockRestore();
    }
  });

  test('writes the processed JSON before calling onComplete when no tests match', async () => {
    const dir = fs.mkdtempSync(path.join(tmpdir(), 'jest-collect-'));
    const outputFile = path.join(dir, 'results.json');
    const onComplete = jest.fn(results => {
      expect(JSON.parse(fs.readFileSync(outputFile, 'utf8'))).toEqual(results);
    });

    try {
      await collect(onComplete, {json: true, outputFile});

      expect(onComplete).toHaveBeenCalledTimes(1);
      expect(onComplete).toHaveBeenCalledWith(
        expect.objectContaining({numTotalTests: 0, processed: true}),
      );
    } finally {
      fs.rmSync(dir, {force: true, recursive: true});
    }
  });
});

describe('runJest with changed files', () => {
  const run = (onContext, changedFilesPromise) =>
    runJest({
      changedFilesPromise,
      contexts: [],
      globalConfig: {
        passWithNoTests: true,
        reporters: [['context-reporter', {onContext}]],
        rootDir: '',
        testPathPatterns: new TestPathPatterns([]),
        testSequencer: require.resolve('@jest/test-sequencer'),
        watch: Boolean(changedFilesPromise),
        watchAll: !changedFilesPromise,
      },
      onComplete: jest.fn(),
      outputStream: {write: jest.fn()},
      startRun: jest.fn(),
      testWatcher: {isInterrupted: () => false, isWatchMode: () => true},
    });

  test('does not pass changed files on to a later run without them', async () => {
    const changedFiles = new Set(['/changed.js']);
    const onContext = jest.fn();

    await run(
      onContext,
      Promise.resolve({changedFiles, repos: {git: new Set(['/'])}}),
    );
    await run(onContext);

    const [[firstContext], [secondContext]] = onContext.mock.calls;
    expect(firstContext.changedFiles).toEqual(changedFiles);
    expect(firstContext.sourcesRelatedToTestsInChangedFiles).toEqual(new Set());
    expect(secondContext.changedFiles).toBeUndefined();
    expect(secondContext.sourcesRelatedToTestsInChangedFiles).toBeUndefined();
  });
});

describe('runJest outcome', () => {
  beforeEach(() => {
    exit.mockClear();
  });

  const run = ({
    changedFilesPromise,
    interrupted = false,
    onComplete,
    ...globalConfig
  }) =>
    runJest({
      changedFilesPromise,
      contexts: [],
      globalConfig: {
        passWithNoTests: true,
        reporters: [],
        rootDir: '',
        testPathPatterns: new TestPathPatterns([]),
        testSequencer: require.resolve('@jest/test-sequencer'),
        ...globalConfig,
      },
      onComplete,
      outputStream: {write: jest.fn()},
      startRun: jest.fn(),
      testWatcher: {
        isInterrupted: () => interrupted,
        isWatchMode: () => false,
      },
    });

  test('is `completed` with the processed results', async () => {
    await expect(
      run({testResultsProcessor: 'test-results-processor'}),
    ).resolves.toEqual({
      kind: 'completed',
      results: expect.objectContaining({numTotalTests: 0, processed: true}),
    });
  });

  test('is `interrupted` even if the processor replaces the results', async () => {
    await expect(
      run({
        interrupted: true,
        testResultsProcessor: 'replacing-results-processor',
      }),
    ).resolves.toEqual({kind: 'interrupted', results: {replaced: true}});
  });

  test('is `bailed` with results that are not processed', async () => {
    hasBailed.mockReturnValueOnce(true);
    const onComplete = jest.fn();

    const outcome = await run({
      onComplete,
      testResultsProcessor: 'test-results-processor',
    });

    expect(outcome).toEqual({
      kind: 'bailed',
      results: expect.objectContaining({numTotalTests: 0}),
    });
    expect(outcome.results).not.toHaveProperty('processed');
    expect(onComplete).not.toHaveBeenCalled();
    expect(exit).not.toHaveBeenCalled();
  });

  test('is the failure to find the changed files, without a run', async () => {
    const failure = {kind: 'changed-files-failed', message: 'bad revision'};
    const onComplete = jest.fn();

    await expect(
      run({changedFilesPromise: Promise.resolve(failure), onComplete}),
    ).resolves.toEqual(failure);
    expect(onComplete).not.toHaveBeenCalled();
  });

  test('is `completed` with empty results for `listTests`', async () => {
    const consoleSpy = jest.spyOn(console, 'log').mockImplementation(() => {});

    try {
      await expect(run({listTests: true})).resolves.toEqual({
        kind: 'completed',
        results: expect.objectContaining({numTotalTests: 0}),
      });
    } finally {
      consoleSpy.mockRestore();
    }
  });
});
