/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// This retry runs after the concurrent test.
jest.retryTimes(1);

expect.extend({
  toFailSoftly() {
    this.dontThrow();
    return {message: () => 'failed softly', pass: false};
  },
});

const {promise, resolve} = Promise.withResolvers();
let firstAttempt;

const checkSoftly = async () => {
  await expect(promise).resolves.toBe(1);
  expect(1).toFailSoftly();
};

test('waits for the first attempt', async () => {
  if (firstAttempt) {
    resolve(1);
    await firstAttempt;
  } else {
    firstAttempt = checkSoftly();
  }
});

test.concurrent('concurrent', async () => {});
