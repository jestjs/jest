/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  CoverageReporter,
  DefaultReporter,
  type Reporter,
} from '@jest/reporters';
import {makeEmptyAggregatedTestResult} from '@jest/test-result';
import {makeGlobalConfig} from '@jest/test-utils';
import ReporterDispatcher from '../ReporterDispatcher';

test('runs the reporters ahead of the coverage reporter when building the coverage map fails', async () => {
  const error = new Error('cannot build the coverage map');
  const coverageReporter = new CoverageReporter(makeGlobalConfig(), {
    firstRun: true,
    previousSuccess: true,
  });
  jest.spyOn(coverageReporter, 'getCoverageMap').mockRejectedValue(error);
  jest.spyOn(coverageReporter, 'onRunComplete').mockRejectedValue(error);
  const onRunComplete = jest.fn<NonNullable<Reporter['onRunComplete']>>();

  const dispatcher = new ReporterDispatcher();
  dispatcher.register({onRunComplete} as unknown as Reporter);
  dispatcher.register(coverageReporter);

  await expect(
    dispatcher.onRunComplete(new Set(), makeEmptyAggregatedTestResult()),
  ).rejects.toBe(error);
  expect(onRunComplete).toHaveBeenCalledTimes(1);
});

test('clears coverage, console, import durations and v8Coverage from the test result', async () => {
  const dispatcher = new ReporterDispatcher();
  const testResult = {
    console: [{message: 'log', origin: '', type: 'log'}],
    coverage: {},
    importDurations: {},
    v8Coverage: [
      {
        codeTransformResult: undefined,
        result: {functions: [], scriptId: '1', url: '/src/file.js'},
      },
    ],
  };

  await dispatcher.onTestFileResult(
    {} as never,
    testResult as never,
    makeEmptyAggregatedTestResult(),
  );

  expect(testResult.coverage).toBeUndefined();
  expect(testResult.console).toBeUndefined();
  expect(testResult.importDurations).toBeUndefined();
  expect(testResult.v8Coverage).toBeUndefined();
});

describe('releaseOutput', () => {
  const originalStdoutWrite = process.stdout.write;
  const originalStderrWrite = process.stderr.write;
  let written: Array<string>;

  beforeEach(() => {
    written = [];
    process.stdout.write = (chunk: string | Uint8Array) => {
      written.push(String(chunk));
      return true;
    };
    process.stderr.write = () => true;
  });

  afterEach(() => {
    process.stdout.write = originalStdoutWrite;
    process.stderr.write = originalStderrWrite;
  });

  test('prints buffered output and unwraps stdout with two default reporters', () => {
    const dispatcher = new ReporterDispatcher();
    dispatcher.register(new DefaultReporter(makeGlobalConfig()));
    dispatcher.register(new DefaultReporter(makeGlobalConfig()));
    process.stdout.write('buffered');
    expect(written).not.toContain('buffered');

    dispatcher.releaseOutput();
    process.stdout.write('direct');

    expect(written.join('')).toContain('buffered');
    expect(written.at(-1)).toBe('direct');
  });

  test('unwraps stdout when the cleanup of a later reporter throws', () => {
    class ThrowingReporter extends DefaultReporter {
      override forceFlushBufferedOutput() {
        throw new Error('cannot flush');
      }
    }
    const dispatcher = new ReporterDispatcher();
    dispatcher.register(new DefaultReporter(makeGlobalConfig()));
    dispatcher.register(new ThrowingReporter(makeGlobalConfig()));

    dispatcher.releaseOutput();
    process.stdout.write('direct');

    expect(written).toContain('direct');
  });
});
