/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

jest.retryTimes(1, {retryImmediately: true});

expect.extend({
  async toHaveBody(response, expected) {
    await expect(response.body).resolves.toBe(expected);
    return {message: () => '', pass: true};
  },
  toHaveBodyLater(response, expected) {
    // eslint-disable-next-line jest/valid-expect
    expect(response.body).resolves.toBe(expected);
    return {message: () => '', pass: true};
  },
});

const wait = () =>
  new Promise(resolve => {
    setTimeout(resolve, 20);
  });

// The matcher only starts during the second attempt, and makes an assertion.
const settleInSecondAttempt = (
  body,
  {inSecondAttempt, matcher = 'toHaveBody'} = {},
) => {
  const {promise, resolve} = Promise.withResolvers();
  let attempt = 0;

  return async () => {
    if (++attempt === 1) {
      // The test ends before this does, so the attempt fails.
      // eslint-disable-next-line jest/valid-expect
      expect(promise).resolves[matcher]('ok');
    } else {
      inSecondAttempt?.();
      resolve({body: body()});
      await wait();
      await wait();
    }
  };
};

test(
  'does not count the assertion of a matcher from the first attempt',
  settleInSecondAttempt(() => Promise.resolve('ok'), {
    inSecondAttempt: () => expect.assertions(1),
  }),
);

test(
  'does not wait for the assertion of a matcher from the first attempt',
  settleInSecondAttempt(() => new Promise(() => {})),
);

test(
  'ignores a failure of a matcher from the first attempt',
  settleInSecondAttempt(() => wait().then(() => 'wrong')),
);

test(
  'ignores a failure that a matcher from the first attempt does not wait for',
  settleInSecondAttempt(() => wait().then(() => 'wrong'), {
    matcher: 'toHaveBodyLater',
  }),
);
