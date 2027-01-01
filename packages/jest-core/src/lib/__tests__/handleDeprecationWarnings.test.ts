/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {PassThrough} from 'node:stream';
import type {ReadStream, WriteStream} from 'node:tty';
import {KEYS} from 'jest-watcher';
import handleDeprecationWarnings from '../handleDeprecationWarnings';

const createStdin = () => {
  const stdin = Object.assign(new PassThrough(), {
    isRaw: false,
    setRawMode(isRaw: boolean) {
      stdin.isRaw = isRaw;
    },
  });
  return stdin;
};

const prompt = (stdin: PassThrough) =>
  handleDeprecationWarnings(
    new PassThrough() as unknown as WriteStream,
    stdin as unknown as ReadStream,
  );

test.each([
  ['Enter', KEYS.ENTER, true],
  ['Esc', KEYS.ESCAPE, false],
  ['Ctrl-C', KEYS.CONTROL_C, false],
  ['Ctrl-D', KEYS.CONTROL_D, false],
])('%s ends the prompt and restores stdin', async (_, key, expected) => {
  const stdin = createStdin();
  const shouldContinue = prompt(stdin);
  expect(stdin.isRaw).toBe(true);

  stdin.write(key);

  await expect(shouldContinue).resolves.toBe(expected);
  expect(stdin.isRaw).toBe(false);
  expect(stdin.listenerCount('data')).toBe(0);
  expect(stdin.readableFlowing).toBe(false);
});

test('keeps stdin raw and flowing if the caller already reads it', async () => {
  const stdin = createStdin();
  const onData = jest.fn();
  stdin.setRawMode(true);
  stdin.on('data', onData);
  const shouldContinue = prompt(stdin);

  stdin.write(KEYS.ENTER);

  await expect(shouldContinue).resolves.toBe(true);
  expect(stdin.isRaw).toBe(true);
  expect(stdin.listeners('data')).toEqual([onData]);
  expect(stdin.readableFlowing).toBe(true);
});
