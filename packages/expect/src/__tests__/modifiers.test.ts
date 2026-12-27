/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {expect as jestExpect} from '../';

const modifiers = ['not', 'rejects', 'resolves'] as const;

test('lists the modifiers and every matcher', () => {
  const expectation = jestExpect(1);
  const [first, second, third, ...names] = Object.keys(expectation);

  expect([first, second, third]).toEqual(modifiers);
  expect(names).toContain('toBe');
  expect(Object.keys(expectation.not)).toEqual(names);
  for (const modifier of ['rejects', 'resolves'] as const) {
    expect(Object.keys(expectation[modifier])).toEqual(['not', ...names]);
    expect(Object.keys(expectation[modifier].not)).toEqual(names);
  }
});

test.each(modifiers)('creates the matchers of `.%s` once', modifier => {
  const expectation = jestExpect(1);

  expect(expectation[modifier]).toBe(expectation[modifier]);
  expect(expectation[modifier]).not.toBe(jestExpect(1)[modifier]);
});

// A getter per expectation would give each one its own hidden class in V8,
// which uses a lot of memory in tests with many assertions.
test.each(modifiers)('shares the getter of `.%s`', modifier => {
  const getGetter = (value: unknown) =>
    Object.getOwnPropertyDescriptor(jestExpect(value), modifier)!.get;

  expect(getGetter(1)).toBeInstanceOf(Function);
  expect(getGetter(1)).toBe(getGetter({}));
});

test.each(modifiers)('allows replacing `.%s`', modifier => {
  const expectation: any = jestExpect(1);
  const replacement = {};
  expectation[modifier] = replacement;

  expect(expectation[modifier]).toBe(replacement);
  expect(jestExpect(1)[modifier]).not.toBe(replacement);
});

test.each([
  ['a copy', (expectation: any) => ({...expectation})],
  ['an object that inherits from it', Object.create],
  ['a frozen expectation', Object.freeze],
  ['a proxy', (expectation: any) => new Proxy(expectation, {})],
])('modifiers work on %s', async (_, wrap) => {
  wrap(jestExpect(1)).not.toBe(2);
  expect(() => wrap(jestExpect(1)).not.toBe(1)).toThrow('not');
  await wrap(jestExpect(Promise.resolve(1))).resolves.toBe(1);
  await wrap(jestExpect(Promise.reject(1))).rejects.not.toBe(2);
});

test('modifiers work while a test mocks `Object.defineProperty`', async () => {
  const spy = jest.spyOn(Object, 'defineProperty').mockReturnValue({});
  try {
    jestExpect(1).toBe(1);
    jestExpect(1).not.toBe(2);
    await jestExpect(Promise.resolve(1)).resolves.toBe(1);
    await jestExpect(Promise.reject(1)).rejects.toBe(1);
    jestExpect(spy.mock.calls).toEqual([]);
  } finally {
    spy.mockRestore();
  }
});

test.each([
  ['resolves', () => Promise.reject(1)],
  ['rejects', () => Promise.resolve(1)],
] as const)(
  '`.%s` reports where `expect()` was called',
  async (modifier, createPromise) => {
    const callExpect = () => jestExpect(createPromise());
    const expectation = callExpect();

    await expect(expectation[modifier].toBe(1)).rejects.toMatchObject({
      stack: expect.stringContaining('callExpect'),
    });
  },
);
