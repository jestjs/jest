/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

const promise = Promise.reject(new Error('rejected while loading'));
await new Promise(resolve => setTimeout(resolve, 10));

test('handles the rejection', async () => {
  await expect(promise).rejects.toThrow('rejected while loading');
});
