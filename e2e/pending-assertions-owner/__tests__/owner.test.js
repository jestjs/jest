/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/* eslint-disable jest/valid-expect */

const later = () =>
  new Promise(resolve => {
    setTimeout(resolve, 20);
  });
let settle;
const settledLater = () => {
  const {promise, resolve} = Promise.withResolvers();
  settle = resolve;
  return promise;
};

expect.extend({
  async toFailLater() {
    await later();
    return {message: () => 'failed later', pass: false};
  },
  toFailSoftly() {
    this.dontThrow();
    return {message: () => 'failed softly', pass: false};
  },
  async toPassAfter(_, promise) {
    await promise;
    return {message: () => '', pass: true};
  },
  async toPassLater() {
    await later();
    return {message: () => '', pass: true};
  },
  toPassWithCheck(value) {
    expect(value).toBe(1);
    return {message: () => '', pass: true};
  },
  toStayPending: () => new Promise(() => {}),
  async toThrowAfter(_, promise) {
    await promise;
    throw new Error('thrown late');
  },
  async toWaitFor(promise, value) {
    await expect(promise).resolves.toBe(value);
    return {message: () => '', pass: true};
  },
});

test('starts an assertion that never settles', () => {
  expect(settledLater()).resolves.toStayPending();
});

test('settles its promise', async () => {
  settle(1);
  await Promise.resolve();
});

test('starts an assertion that fails', () => {
  expect(settledLater()).resolves.toFailLater();
});

test('lets it fail', async () => {
  settle(1);
  await later();
  await later();
});

test('starts an assertion with the wrong result', () => {
  expect(settledLater()).rejects.toBe(1);
});

test('settles it the wrong way', async () => {
  settle(1);
  await later();
});

test('starts assertions that pass', () => {
  const promise = settledLater();
  expect(promise).resolves.toBe(1);
  expect(promise).resolves.toPassLater();
  expect(promise).resolves.toPassWithCheck();
});

test('does not count them', async () => {
  expect.assertions(0);
  settle(1);
  await later();
  await later();
});

test('starts an assertion that fails without throwing', () => {
  expect(settledLater()).resolves.toFailSoftly();
});

test('gets the failure, since nothing else would report it', async () => {
  settle(1);
  await later();
});

test('starts a matcher that makes an assertion', () => {
  expect(settledLater()).toWaitFor(1);
});

test('starts an async matcher', () => {
  expect(1).toPassAfter(settledLater());
});

test('does not count the async matcher', async () => {
  expect.assertions(0);
  settle();
  await later();
});

test('starts an async matcher after resolves', async () => {
  const promise = settledLater();
  expect(Promise.resolve(1)).resolves.toPassAfter(promise);
  expect(Promise.resolve(1)).resolves.toThrowAfter(promise);
  await later();
});

test('does not count the async matcher after resolves', async () => {
  expect.assertions(0);
  settle();
  await later();
});

test('fails softly before it ends too early', () => {
  expect(1).toFailSoftly();
  expect(settledLater()).resolves.toBe(1);
});

test('keeps only its own soft failure', async () => {
  expect(1).toFailSoftly();
  settle(1);
  await later();
});

test('async matcher after resolves, awaited', async () => {
  await expect(Promise.resolve(1)).resolves.toPassLater();
});

test('async matcher after rejects fails', async () => {
  await expect(Promise.reject(1)).rejects.toFailLater();
});

test('failures that the test handles', async () => {
  const sync = expect(Promise.resolve(1)).resolves.toBe(2);
  const async = expect(Promise.resolve(1)).resolves.toFailLater();

  await expect(sync).rejects.toThrow('toBe');
  await expect(async).rejects.toThrow('failed later');
});

test('async matcher after resolves, not awaited, but finished', async () => {
  expect(Promise.resolve(1)).resolves.toPassLater();
  await later();
  await later();
});

test('times out before it makes an assertion', async () => {
  await settledLater();
  expect(new Promise(() => {})).resolves.toBe(1);
}, 50);

test('is not blamed for the assertion after the timeout', async () => {
  settle();
  await later();
});

test('does not await a helper', () => {
  const helper = async () => {
    await settledLater();
    expect(new Promise(() => {})).resolves.toBe(1);
  };
  helper();
});

test('is not blamed for the assertion of the helper', async () => {
  settle();
  await later();
});
