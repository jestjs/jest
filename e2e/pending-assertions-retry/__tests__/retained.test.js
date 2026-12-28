/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

jest.retryTimes(1, {retryImmediately: true});
jest.setTimeout(200);

let assertion;
let settle;

test('waits for the assertion of the first attempt', async () => {
  if (assertion) {
    settle('wrong');
    await assertion;
  } else {
    const {promise, resolve} = Promise.withResolvers();
    settle = resolve;
    // eslint-disable-next-line jest/valid-expect
    assertion = expect(promise).resolves.toBe('right');
  }
});
