/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

const turnOfEventLoop = () =>
  new Promise(resolve => {
    setImmediate(resolve);
  });
const {promise, resolve} = Promise.withResolvers();
const cleanups = [];

expect.extend({
  async toPassAfter(_, settled) {
    await settled;
    return {message: () => '', pass: true};
  },
});

test('awaits an assertion for too long', async () => {
  try {
    await expect(promise).resolves.toBe(1);
  } finally {
    cleanups.push('one');
  }
}, 50);

test('cleaned up after it', async () => {
  resolve(1);
  await turnOfEventLoop();
  expect(cleanups).toEqual(['one']);
});

const second = Promise.withResolvers();

test('awaits several assertions for too long', async () => {
  try {
    await Promise.all([
      expect(second.promise).resolves.toBe(1),
      expect(1).toPassAfter(second.promise),
      expect(Promise.resolve(1)).resolves.toPassAfter(second.promise),
    ]);
  } finally {
    cleanups.push('several');
  }
}, 50);

test('cleaned up after them', async () => {
  second.resolve(1);
  await turnOfEventLoop();
  expect(cleanups).toEqual(['one', 'several']);
});
