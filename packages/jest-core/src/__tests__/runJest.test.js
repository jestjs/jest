/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {tmpdir} from 'node:os';
import * as path from 'node:path';
import * as fs from 'graceful-fs';
import {TestPathPatterns} from '@jest/pattern';
import {makeProjectConfig} from '@jest/test-utils';
import SearchSource from '../SearchSource';
import {hasBailed} from '../TestScheduler';
import runJest from '../runJest';

jest.mock('@jest/console');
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
  const run = ({
    changedFilesPromise,
    contexts = [],
    interrupted = false,
    onComplete,
    ...globalConfig
  }) =>
    runJest({
      changedFilesPromise,
      contexts,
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
  });

  test('is `no-tests` without reporting the run', async () => {
    const onComplete = jest.fn();

    await expect(run({onComplete, passWithNoTests: false})).resolves.toEqual({
      kind: 'no-tests',
      message: expect.stringContaining('No tests found'),
    });
    expect(onComplete).not.toHaveBeenCalled();
  });

  test.each([
    ['without `passWithNoTests`', {passWithNoTests: false}],
    ['in watch mode', {watch: true}],
  ])('is `no-repository` %s', async (_, globalConfig) => {
    const changedFilesPromise = Promise.resolve({
      changedFiles: new Set(),
      repos: {git: new Set(), hg: new Set(), sl: new Set()},
    });
    const onComplete = jest.fn();

    await expect(
      run({changedFilesPromise, onComplete, ...globalConfig}),
    ).resolves.toEqual({
      kind: 'no-repository',
      message: expect.stringContaining('git or hg repository'),
    });
    expect(onComplete).not.toHaveBeenCalled();
  });

  test('is the failure to find the changed files, without a run', async () => {
    const failure = {kind: 'changed-files-failed', message: 'bad revision'};
    const onComplete = jest.fn();

    await expect(
      run({changedFilesPromise: Promise.resolve(failure), onComplete}),
    ).resolves.toEqual(failure);
    expect(onComplete).not.toHaveBeenCalled();
  });

  test('is `listed` with each test path once for `listTests`', async () => {
    const context = {
      config: makeProjectConfig(),
      hasteFS: {getSize: () => 1},
    };
    const consoleSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
    const getTestPaths = jest
      .spyOn(SearchSource.prototype, 'getTestPaths')
      .mockImplementation(async () => ({
        tests: ['/a.test.js', '/b.test.js'].map(testPath => ({
          context,
          path: testPath,
        })),
      }));

    try {
      const outcome = await run({
        contexts: [context, context],
        listTests: true,
      });

      expect(outcome).toEqual({
        kind: 'listed',
        testPaths: expect.arrayContaining(['/a.test.js', '/b.test.js']),
      });
      expect(outcome.testPaths).toHaveLength(2);
      expect(consoleSpy).not.toHaveBeenCalled();
    } finally {
      consoleSpy.mockRestore();
      getTestPaths.mockRestore();
    }
  });
});
