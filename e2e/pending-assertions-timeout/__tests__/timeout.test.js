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
  toBeSoftly(received, expected) {
    this.dontThrow();
    return {message: () => 'failed softly', pass: received === expected};
  },
  // Fails without throwing, then keeps running.
  async toFailSoftlyThenWait(_, settled) {
    expect(1).toBeSoftly(2);
    await settled;
    return {message: () => '', pass: true};
  },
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

const input = Promise.withResolvers();
const passes = Promise.withResolvers();
const fails = Promise.withResolvers();

test('awaits matchers that keep running after a soft failure', async () => {
  const waitFor = async (settled, name) => {
    try {
      await expect(input.promise).resolves.toFailSoftlyThenWait(settled);
    } catch (error) {
      cleanups.push(`${name}: ${error.message}`);
    }
  };
  await Promise.all([
    waitFor(passes.promise, 'passes'),
    waitFor(fails.promise, 'fails'),
  ]);
}, 50);

test('cleaned up after each matcher finished', async () => {
  cleanups.length = 0;
  input.resolve(1);
  await turnOfEventLoop();
  expect(cleanups).toEqual([]);

  passes.resolve();
  await turnOfEventLoop();
  expect(cleanups).toEqual(['passes: failed softly']);

  fails.reject(new Error('late error'));
  await turnOfEventLoop();
  expect(cleanups).toEqual(['passes: failed softly', 'fails: late error']);
});
