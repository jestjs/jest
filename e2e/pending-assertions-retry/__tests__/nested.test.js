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
  async toHaveBody(response, expected) {
    await expect(response.body).resolves.toBe(expected);
    return {message: () => '', pass: true};
  },
  toHaveBodyLater(response, expected) {
    // eslint-disable-next-line jest/valid-expect
    expect(response.body).resolves.toBe(expected);
    return {message: () => '', pass: true};
  },
  async toHaveBodyThatFailsSoftly(response) {
    await response.body;
    expect(1).toFailSoftly();
    return {message: () => '', pass: true};
  },
  async toHaveBodyThatStartsAnother(response) {
    await response.body;
    // eslint-disable-next-line jest/valid-expect
    expect(new Promise(() => {})).resolves.toBe(1);
    return {message: () => '', pass: true};
  },
  toHaveCheckedBody() {
    expect.assertions(1);
    return {message: () => '', pass: true};
  },
  async toHaveParsedBody(response, expected) {
    const body = await response.body;
    expect(body).toBe(expected);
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
  'does not count an assertion after an `await` in a matcher from the first attempt',
  settleInSecondAttempt(() => Promise.resolve('ok'), {
    inSecondAttempt: () => expect.assertions(1),
    matcher: 'toHaveParsedBody',
  }),
);

test(
  'does not use the assertion count that a matcher from the first attempt expects',
  settleInSecondAttempt(() => Promise.resolve('ok'), {
    inSecondAttempt: () => {
      expect.assertions(2);
      expect(1).toBe(1);
    },
    matcher: 'toHaveCheckedBody',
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

test(
  'ignores a soft failure after an `await` in a matcher from the first attempt',
  settleInSecondAttempt(() => Promise.resolve('ok'), {
    matcher: 'toHaveBodyThatFailsSoftly',
  }),
);

test(
  'ignores an unfinished assertion after an `await` in a matcher from the first attempt',
  settleInSecondAttempt(() => Promise.resolve('ok'), {
    matcher: 'toHaveBodyThatStartsAnother',
  }),
);
