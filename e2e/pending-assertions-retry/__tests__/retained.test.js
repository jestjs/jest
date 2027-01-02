/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

jest.retryTimes(1, {retryImmediately: true});

expect.extend({
  async toFailAfter(_, promise) {
    await promise;
    return {message: () => 'failed later', pass: false};
  },
});

test.each([
  ['matcher', promise => expect(promise).resolves.toBe('right')],
  ['promise', promise => expect(promise).rejects.toBe('right')],
  ['async matcher', promise => expect(1).toFailAfter(promise)],
])('waits for the %s of the first attempt', async (name, check) => {
  globalThis.attempts ??= {};
  const first = globalThis.attempts[name];
  if (first) {
    first.settle('wrong');
    await first.assertion;
  } else {
    const {promise, resolve} = Promise.withResolvers();
    globalThis.attempts[name] = {assertion: check(promise), settle: resolve};
  }
});
