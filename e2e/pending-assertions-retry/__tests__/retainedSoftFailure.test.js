/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

jest.retryTimes(1, {retryImmediately: true});

expect.extend({
  toFailSoftly() {
    this.dontThrow();
    return {message: () => 'failed softly', pass: false};
  },
  async toFailSoftlyInside(_, promise) {
    await promise;
    expect(1).toFailSoftly();
    return {message: () => '', pass: true};
  },
  async toFailSoftlyLater(_, promise) {
    this.dontThrow();
    await promise;
    return {message: () => 'failed softly', pass: false};
  },
});

test.each([
  ['matcher', promise => expect(promise).resolves.toFailSoftly()],
  ['async matcher', promise => expect(1).toFailSoftlyLater(promise)],
  [
    'async matcher after resolves',
    promise => expect(Promise.resolve(1)).resolves.toFailSoftlyLater(promise),
  ],
  [
    'matcher inside an async matcher',
    promise => expect(1).toFailSoftlyInside(promise),
  ],
  [
    'matcher after another assertion',
    async promise => {
      await expect(promise).resolves.toBe(1);
      expect(1).toFailSoftly();
    },
  ],
])('%s', async (_, check) => {
  const {promise, resolve} = Promise.withResolvers();
  globalThis.attempts ??= {};
  const first = globalThis.attempts[expect.getState().currentTestName];
  if (first) {
    first.resolve(1);
    await first.assertion;
    return;
  }
  globalThis.attempts[expect.getState().currentTestName] = {
    assertion: check(promise),
    resolve,
  };
  await Promise.resolve();
});
