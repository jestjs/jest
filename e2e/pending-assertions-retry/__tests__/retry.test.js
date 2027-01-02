/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

jest.retryTimes(1, {retryImmediately: true});

let settle;

test('makes its only assertion in the first attempt', async () => {
  if (settle) {
    expect.hasAssertions();
    settle(1);
    await new Promise(resolve => {
      setTimeout(resolve, 20);
    });
  } else {
    const {promise, resolve} = Promise.withResolvers();
    settle = resolve;
    // eslint-disable-next-line jest/valid-expect
    expect(promise).resolves.toBe(1);
  }
});
