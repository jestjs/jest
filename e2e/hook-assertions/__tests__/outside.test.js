/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

expect(1).toBe(1);
// Outside of tests and hooks, these have no effect.
expect.assertions(5);
expect.hasAssertions();

test('makes no assertion', () => {
  expect.assertions(0);
});

describe('hook that fails after an assertion', () => {
  beforeAll(() => {
    expect.hasAssertions();
    expect(1).toBe(1);
    throw new Error('from the hook');
  });

  test('fails', () => {});
});

test('makes no assertion after the hook', () => {
  expect.assertions(0);
});
