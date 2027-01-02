/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {ChildProcess} from 'node:child_process';
import * as path from 'node:path';
import {PassThrough} from 'node:stream';
import type {SCMAdapter} from '../types';

const mockRunCommand = jest.fn<typeof import('../runCommand').default>();
jest.mock('../runCommand', () => ({
  __esModule: true,
  default: mockRunCommand,
}));

const kill = jest.fn();
let sl: SCMAdapter;

// Prints the output, and ends with it even if the process was stopped.
const mockOutput = (output: string) => {
  mockRunCommand.mockImplementation(
    async (_command, _args, _options, onStart) => {
      const stdout = new PassThrough();
      onStart!({kill, stdout} as unknown as ChildProcess);
      stdout.end(output);
      await new Promise(resolve => stdout.once('end', resolve));
      return output;
    },
  );
};

beforeEach(() => {
  jest.resetModules();
  mockRunCommand.mockReset();
  kill.mockReset();
  sl = (require('../sl') as typeof import('../sl')).default;
});

test('returns the root that Sapling prints', async () => {
  mockOutput('/repo');

  await expect(sl.getRoot(__dirname)).resolves.toBe('/repo');
  expect(mockRunCommand).toHaveBeenCalledWith(
    'sl',
    ['root'],
    {cwd: __dirname, env: expect.objectContaining({HGPLAIN: '1'})},
    expect.any(Function),
  );
  expect(kill).not.toHaveBeenCalled();
});

test('returns null if the command fails', async () => {
  mockRunCommand.mockRejectedValue(new Error('Command failed'));

  await expect(sl.getRoot(__dirname)).resolves.toBeNull();
});

test('stops the steam locomotive and does not start it again', async () => {
  mockOutput('\u001B[1m');

  await expect(sl.getRoot(__dirname)).resolves.toBeNull();
  await expect(sl.getRoot(__dirname)).resolves.toBeNull();
  expect(kill).toHaveBeenCalledWith('SIGKILL');
  expect(mockRunCommand).toHaveBeenCalledTimes(1);
});

test('lists removed and missing files as changed', async () => {
  mockRunCommand.mockResolvedValue('removed.js\nmissing.js');

  await expect(sl.findChangedFiles(__dirname, {})).resolves.toEqual([
    path.join(__dirname, 'removed.js'),
    path.join(__dirname, 'missing.js'),
  ]);
  expect(mockRunCommand).toHaveBeenCalledWith(
    'sl',
    ['status', '-amnrdu'],
    expect.anything(),
  );
});
