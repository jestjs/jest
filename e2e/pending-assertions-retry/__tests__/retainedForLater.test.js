/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

jest.retryTimes(2, {retryImmediately: true});

expect.extend({
  toFailSoftly(received) {
    this.dontThrow();
    return {message: () => `${received} failed softly`, pass: false};
  },
});

const {promise, resolve} = Promise.withResolvers();
let attempt = 0;
let firstAttempt;

const checkSoftly = async () => {
  await expect(promise).resolves.toBe(1);
  expect('first attempt').toFailSoftly();
};

test('waits for the first attempt after an attempt that fails softly', async () => {
  attempt++;
  if (attempt === 1) {
    firstAttempt = checkSoftly();
  } else if (attempt === 2) {
    expect('second attempt').toFailSoftly();
  } else {
    resolve(1);
    await firstAttempt;
  }
});
