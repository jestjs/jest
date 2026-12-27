/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/* eslint-disable jest/valid-expect */

const later = value =>
  new Promise(resolve => {
    setTimeout(resolve, 100, value);
  });
const never = new Promise(() => {});

test('resolves, never settles', () => {
  expect(never).resolves.toBe(1);
});

test('rejects, never settles', () => {
  expect(never).rejects.toBe(1);
});

test('fails after the test', () => {
  expect(later(1)).resolves.toBe(2);
});

test.concurrent('concurrent, not awaited', async () => {
  expect(never).resolves.toBe(1);
});

test.concurrent('concurrent, awaited', async () => {
  await expect(later(1)).resolves.toBe(1);
});

test('awaited', async () => {
  await expect(later(1)).resolves.toBe(1);
  await expect(Promise.reject(1)).rejects.toBe(1);
});

test('returned', () => expect(later(1)).resolves.toBe(1));

test('not awaited, but finished', async () => {
  expect(Promise.resolve(1)).resolves.toBe(1);
  await later();
});

test('waits for the late failure', async () => {
  await later();
  await later();
});
