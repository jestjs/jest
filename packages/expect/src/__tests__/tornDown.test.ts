/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {expect as jestExpect} from '../';

const message =
  'You are trying to use `expect` after the Jest environment has been torn down.';

// The environment deletes the contents of the matchers object at teardown. This
// test file shares that object, so put them back before using `expect` again.
const getErrorAfterTeardown = async (
  callback: () => unknown,
): Promise<unknown> => {
  const matchersObject = (globalThis as any)[
    Symbol.for('$$jest-matchers-object')
  ];
  const contents = {...matchersObject};
  for (const key of Object.keys(contents)) {
    delete matchersObject[key];
  }
  try {
    await callback();
    return undefined;
  } catch (error) {
    return error;
  } finally {
    Object.assign(matchersObject, contents);
  }
};

const expectationFromBefore = jestExpect(1);

test.each([
  ['expect()', () => jestExpect(1)],
  ['a matcher', () => expectationFromBefore.toBe(1)],
  ['expect.getState()', () => jestExpect.getState()],
  ['expect.assertions()', () => jestExpect.assertions(1)],
  ['expect.extend()', () => jestExpect.extend({})],
  [
    'expect.addEqualityTesters()',
    () => jestExpect.addEqualityTesters([() => undefined]),
  ],
])('%s explains that the environment is gone', async (_, callback) => {
  const error = await getErrorAfterTeardown(callback);

  expect(error).toBeInstanceOf(ReferenceError);
  expect(error).toHaveProperty('message', expect.stringContaining(message));
});

jestExpect.extend({
  async toBeEventually(received: Promise<unknown>, expected: unknown) {
    const value = await received;
    return {message: () => '', pass: value === expected};
  },
  async toFinish({promise}: {promise: Promise<unknown>}) {
    await promise;
    return {message: () => '', pass: true};
  },
});

test.each([
  [
    'resolves',
    (promise: Promise<unknown>) => jestExpect(promise).resolves.toBe(1),
  ],
  [
    'rejects',
    (promise: Promise<unknown>) =>
      jestExpect(
        promise.then(() => {
          throw new Error('rejected');
        }),
      ).rejects.toThrow('rejected'),
  ],
  [
    'an async matcher',
    (promise: Promise<unknown>) =>
      (jestExpect(promise) as any).toBeEventually(1),
  ],
  [
    'an async matcher after `.resolves`',
    (promise: Promise<unknown>) =>
      (jestExpect(Promise.resolve({promise})) as any).resolves.toFinish(),
  ],
])(
  'an assertion with %s that nobody awaited points at the assertion',
  async (_, startAssertion) => {
    const {promise, resolve} = Promise.withResolvers<unknown>();
    const callAssertion = () => startAssertion(promise);
    const assertion = callAssertion();
    // An async matcher only starts once `.resolves` has settled.
    await new Promise(resolve => setImmediate(resolve));

    const error = await getErrorAfterTeardown(() => {
      resolve(1);
      return assertion;
    });

    expect(error).toHaveProperty('message', expect.stringContaining(message));
    expect(error).toHaveProperty(
      'stack',
      expect.stringContaining('callAssertion'),
    );
  },
);

test('assertions with a promise work before teardown', async () => {
  await jestExpect(Promise.resolve(1)).resolves.toBe(1);
  await (jestExpect(Promise.resolve(1)) as any).toBeEventually(1);
});
