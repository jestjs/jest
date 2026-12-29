/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import exit from 'exit-x';
import {runCLI} from '@jest/core';
import {run} from '../run';

jest.mock('exit-x');
jest.mock('../parseValidArgv', () => () => ({$0: 'jest', _: []}));
jest.mock('@jest/core', () => ({runCLI: jest.fn()}));

afterEach(() => {
  jest.restoreAllMocks();
  jest.clearAllMocks();
});

async function reportError(error: Error) {
  jest.mocked(runCLI).mockRejectedValueOnce(error);
  const stderr = jest.spyOn(console, 'error').mockImplementation(() => {});

  await expect(run([])).rejects.toBe(error);
  expect(exit).toHaveBeenCalledWith(1);
  return stderr.mock.calls.flat().join('\n');
}

test('prints each cause once even when the chain is circular', async () => {
  const cause = Object.assign(new Error('broken binding'), {
    code: 'ERR_DLOPEN_FAILED',
  });
  const error = new Error('resolver failed', {cause});
  cause.cause = error;

  const output = await reportError(error);

  expect(output.match(/resolver failed/g)).toHaveLength(1);
  expect(output.match(/broken binding/g)).toHaveLength(1);
  expect(output).toContain('[ERR_DLOPEN_FAILED] Error: broken binding');
});

test('does not invoke a cause getter while reporting an error', async () => {
  const get = jest.fn(() => {
    throw new Error('unexpected getter');
  });
  const error = Object.defineProperty(new Error('bad config'), 'cause', {get});

  expect(await reportError(error)).toContain(error.message);
  expect(get).not.toHaveBeenCalled();
});
