/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/* eslint-disable jest/valid-expect, unicorn/no-thenable */

const later = value =>
  new Promise(resolve => {
    setTimeout(resolve, 100, value);
  });
const never = new Promise(() => {});

expect.extend({
  async toSettle(_, promise) {
    await promise;
    return {message: () => '', pass: true};
  },
});

test('resolves, never settles', () => {
  expect(never).resolves.toBe(1);
});

test('rejects, never settles', () => {
  expect(never).rejects.toBe(1);
});

test('async matcher, never settles', () => {
  expect(1).toSettle(never);
});

test('async matcher after resolves, never settles', async () => {
  expect(Promise.resolve(1)).resolves.toSettle(never);
  await later();
});

test('unusual promise, never settles', () => {
  expect({then: () => ({})}).resolves.toBe(1);
});

test('unusual promise, throws', () => {
  const thenable = {
    then() {
      throw new Error('from then');
    },
  };
  expect(() => expect(thenable).resolves.toBe(1)).toThrow('from then');
});

test('fails after the test', () => {
  expect(later(1)).resolves.toBe(2);
});

test.concurrent('concurrent, not awaited', async () => {
  expect(never).resolves.toBe(1);
});

test.concurrent('concurrent, awaited', async () => {
  await expect(later(1)).resolves.toBe(1);
});

test('awaited', async () => {
  await expect(later(1)).resolves.toBe(1);
  await expect(Promise.reject(1)).rejects.toBe(1);
  await expect(1).toSettle(later());
});

test('awaited, with mocked built-ins', async () => {
  const spies = [
    jest.spyOn(Set.prototype, 'add').mockReturnThis(),
    jest.spyOn(Set.prototype, 'delete').mockReturnValue(false),
    jest.spyOn(Array.prototype, 'push').mockReturnValue(0),
  ];
  try {
    await expect(Promise.resolve(1)).resolves.toBe(1);
  } finally {
    for (const spy of spies) {
      spy.mockRestore();
    }
  }
});

test('never settles, with a mocked push', () => {
  const spy = jest.spyOn(Array.prototype, 'push').mockReturnValue(0);
  try {
    expect(new Promise(() => {})).resolves.toBe(1);
  } finally {
    spy.mockRestore();
  }
});

test('returned', () => expect(later(1)).resolves.toBe(1));

test('not awaited, but finished', async () => {
  expect(Promise.resolve(1)).resolves.toBe(1);
  await later();
});

test('waits for the late failure', async () => {
  await later();
  await later();
});
