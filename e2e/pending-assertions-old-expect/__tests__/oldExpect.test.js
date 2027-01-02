/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

test('never settles', () => {
  // eslint-disable-next-line jest/valid-expect
  expect(new Promise(() => {})).resolves.toBe(1);
});

test('matcher', async () => {
  expect(1).toBe(1);
  await expect(Promise.resolve(1)).resolves.toBe(1);
  await expect(Promise.reject(1)).rejects.toBe(1);
});

test('resolves', async () => {
  await expect(Promise.resolve(1)).resolves.toBe(1);
});
