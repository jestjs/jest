/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {ChildProcess} from 'node:child_process';
import {type Output, type Result, x} from 'tinyexec';
import runCommand from '../runCommand';

jest.mock('tinyexec', () => ({x: jest.fn()}));

const mockX = jest.mocked(x);

const child = {} as ChildProcess;

const mockOutput = (output: Partial<Output>) => {
  mockX.mockReturnValue(
    Object.assign(
      Promise.resolve({exitCode: 0, stderr: '', stdout: '', ...output}),
      {process: child},
    ) as unknown as Result,
  );
};

test('passes on the options and the running process', async () => {
  mockOutput({});
  const options = {cwd: __dirname, env: {A: 'b'}};
  const onStart = jest.fn();

  await runCommand('git', ['status'], options, onStart);

  expect(mockX).toHaveBeenCalledWith('git', ['status'], {
    nodeOptions: options,
    nodePath: false,
  });
  expect(onStart).toHaveBeenCalledWith(child);
});

test.each([
  ['a\nb\n\n', 'a\nb\n'],
  ['a\r\n', 'a'],
  ['a', 'a'],
])('returns %j without the last line break', async (stdout, expected) => {
  mockOutput({stdout});

  await expect(runCommand('git', [], {cwd: __dirname})).resolves.toBe(expected);
});

test.each([
  [{exitCode: 128, stderr: 'fatal: no', stdout: 'out'}, 'fatal: no'],
  [{exitCode: 1, stdout: 'out'}, 'out'],
  // The command was stopped by a signal.
  [{exitCode: undefined}, ''],
])('rejects for %j', async (output, details) => {
  mockOutput(output);

  await expect(
    runCommand('git', ['log', '-1'], {cwd: __dirname}),
  ).rejects.toThrow(new Error(`Command failed: git log -1\n${details}`));
});

test('rejects if the command does not start', async () => {
  mockX.mockReturnValue(
    Promise.reject(new Error('spawn git ENOENT')) as unknown as Result,
  );
  const onStart = jest.fn();

  await expect(
    runCommand('git', [], {cwd: __dirname}, onStart),
  ).rejects.toThrow('spawn git ENOENT');
  expect(onStart).not.toHaveBeenCalled();
});
