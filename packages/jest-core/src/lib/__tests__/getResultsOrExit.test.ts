/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {stripVTControlCharacters as stripAnsi} from 'node:util';
import exit from 'exit-x';
import {makeEmptyAggregatedTestResult} from '@jest/test-result';
import {makeGlobalConfig} from '@jest/test-utils';
import getResultsOrExit, {exitIfChangedFilesFailed} from '../getResultsOrExit';

jest.mock('exit-x', () => jest.fn());

const globalConfig = makeGlobalConfig({testFailureExitCode: 7});

const changedFilesFailure = {
  kind: 'changed-files-failed',
  message: 'fatal: bad revision',
} as const;

let consoleError: jest.Spied<typeof console.error>;
let processExit: jest.Spied<typeof process.exit>;

beforeEach(() => {
  consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
  processExit = jest
    .spyOn(process, 'exit')
    .mockImplementation((() => {}) as typeof process.exit);
});

afterEach(() => {
  consoleError.mockRestore();
  processExit.mockRestore();
});

function expectChangedFilesExit() {
  expect(processExit).toHaveBeenCalledTimes(1);
  expect(processExit).toHaveBeenCalledWith(1);
  expect(consoleError).toHaveBeenCalledTimes(1);
  expect(stripAnsi(String(consoleError.mock.calls[0][0]))).toBe(
    '\n\nfatal: bad revision',
  );
}

describe('getResultsOrExit', () => {
  test.each(['completed', 'interrupted'] as const)(
    'returns the results of a run that is `%s`',
    async kind => {
      const results = makeEmptyAggregatedTestResult();

      await expect(
        getResultsOrExit({kind, results}, globalConfig),
      ).resolves.toBe(results);
      expect(processExit).not.toHaveBeenCalled();
    },
  );

  test('exits with `testFailureExitCode` after a bail and does not return', async () => {
    const onReturn = jest.fn();
    void getResultsOrExit(
      {kind: 'bailed', results: makeEmptyAggregatedTestResult()},
      globalConfig,
    ).then(onReturn);
    await new Promise(resolve => setImmediate(resolve));

    expect(exit).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledWith(7);
    expect(onReturn).not.toHaveBeenCalled();
  });

  test('prints why the changed files are not known and exits with 1', async () => {
    await getResultsOrExit(changedFilesFailure, globalConfig);

    expectChangedFilesExit();
  });
});

describe('exitIfChangedFilesFailed', () => {
  test('prints why the changed files are not known and exits with 1', async () => {
    await exitIfChangedFilesFailed(Promise.resolve(changedFilesFailure));

    expectChangedFilesExit();
  });

  test('does not exit when the changed files are known or not needed', async () => {
    await exitIfChangedFilesFailed(undefined);
    await exitIfChangedFilesFailed(
      Promise.resolve({
        changedFiles: new Set(),
        repos: {git: new Set(), hg: new Set(), sl: new Set()},
      }),
    );

    expect(processExit).not.toHaveBeenCalled();
  });
});
