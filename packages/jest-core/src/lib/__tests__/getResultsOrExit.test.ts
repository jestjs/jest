/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {tmpdir} from 'node:os';
import * as path from 'node:path';
import {Writable} from 'node:stream';
import type {WriteStream} from 'node:tty';
import {stripVTControlCharacters as stripAnsi} from 'node:util';
import exit from 'exit-x';
import * as fs from 'graceful-fs';
import {makeEmptyAggregatedTestResult} from '@jest/test-result';
import {makeGlobalConfig} from '@jest/test-utils';
import type {RunOutcome} from '../../types';
import getResultsOrExit, {exitIfChangedFilesFailed} from '../getResultsOrExit';

jest.mock('exit-x', () => jest.fn());

const globalConfig = makeGlobalConfig({testFailureExitCode: 7});

let output: string;
const outputStream = new Writable({
  write(chunk, _encoding, callback) {
    output += chunk;
    callback();
  },
}) as WriteStream;

const changedFilesFailure = {
  kind: 'changed-files-failed',
  message: 'fatal: bad revision',
} as const;

let consoleError: jest.Spied<typeof console.error>;
let processExit: jest.Spied<typeof process.exit>;

beforeEach(() => {
  output = '';
  jest.mocked(exit).mockClear();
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

async function expectExit(
  outcome: RunOutcome,
  code: number,
  config = globalConfig,
) {
  const onReturn = jest.fn();
  void getResultsOrExit(outcome, config, outputStream).then(onReturn);
  await new Promise(resolve => setImmediate(resolve));

  expect(exit).toHaveBeenCalledTimes(1);
  expect(exit).toHaveBeenCalledWith(code);
  expect(onReturn).not.toHaveBeenCalled();
}

describe('getResultsOrExit', () => {
  test.each(['completed', 'interrupted'] as const)(
    'returns the results of a run that is `%s`',
    async kind => {
      const results = makeEmptyAggregatedTestResult();

      await expect(
        getResultsOrExit({kind, results}, globalConfig, outputStream),
      ).resolves.toBe(results);
      expect(processExit).not.toHaveBeenCalled();
    },
  );

  describe('with a list of tests', () => {
    const outcome: RunOutcome = {
      kind: 'listed',
      testPaths: ['/a.test.js', '/b.test.js'],
    };

    test.each([
      [false, '/a.test.js\n/b.test.js'],
      [true, '["/a.test.js","/b.test.js"]'],
    ])(
      'prints it to stdout and returns empty results, `json`: %s',
      async (json, expected) => {
        const consoleLog = jest
          .spyOn(console, 'log')
          .mockImplementation(() => {});

        try {
          await expect(
            getResultsOrExit(outcome, makeGlobalConfig({json}), outputStream),
          ).resolves.toEqual(makeEmptyAggregatedTestResult());
          expect(consoleLog.mock.calls).toEqual([[expected]]);
          expect(output).toBe('');
        } finally {
          consoleLog.mockRestore();
        }
      },
    );

    test('writes it to `outputFile` without a final newline', async () => {
      const directory = fs.mkdtempSync(path.join(tmpdir(), 'jest-list-'));
      const outputFile = path.join(directory, 'tests.txt');

      try {
        await getResultsOrExit(
          outcome,
          makeGlobalConfig({outputFile}),
          outputStream,
        );

        expect(fs.readFileSync(outputFile, 'utf8')).toBe(
          '/a.test.js\n/b.test.js',
        );
      } finally {
        fs.rmSync(directory, {force: true, recursive: true});
      }
    });
  });

  test('exits with `testFailureExitCode` after a bail', async () => {
    await expectExit(
      {kind: 'bailed', results: makeEmptyAggregatedTestResult()},
      7,
    );
    expect(output).toBe('');
  });

  test('prints the message to the output stream and exits with 1 without tests', async () => {
    await expectExit({kind: 'no-tests', message: 'No tests found'}, 1);
    expect(output).toBe('No tests found\n');
  });

  test.each([
    [
      'suggests `--passWithNoTests`',
      {watch: false},
      'Not a repository.\nRun with `--passWithNoTests` to exit with code 0\n',
    ],
    [
      'suggests `--watchAll` in watch mode',
      {watch: true},
      '\n--watch is not supported without git/hg, please use --watchAll\n',
    ],
  ])(
    '%s and exits with 1 without a repository',
    async (_, options, message) => {
      const stderrWrite = jest
        .spyOn(process.stderr, 'write')
        .mockReturnValue(true);

      try {
        await expectExit(
          {kind: 'no-repository', message: 'Not a repository.'},
          1,
          makeGlobalConfig(options),
        );
        expect(
          stderrWrite.mock.calls.map(([text]) => stripAnsi(String(text))),
        ).toEqual([message]);
      } finally {
        stderrWrite.mockRestore();
      }
    },
  );

  test('prints why the changed files are not known and exits with 1', async () => {
    await getResultsOrExit(changedFilesFailure, globalConfig, outputStream);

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
