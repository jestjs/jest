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
  async toPassLater() {
    await later();
    return {message: () => '', pass: true};
  },
  toStayPending: () => new Promise(() => {}),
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
