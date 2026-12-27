/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

expect(1).toBe(1);

beforeAll(() => {
  expect(1).toBe(1);
});

test('first', () => {
  expect.assertions(1);
  expect(1).toBe(1);
});

describe('hooks of a describe block', () => {
  beforeAll(() => {
    expect(1).toBe(1);
  });

  afterAll(() => {
    expect(1).toBe(1);
  });

  beforeEach(() => {
    expect(1).toBe(1);
  });

  afterEach(() => {
    expect(1).toBe(1);
  });

  test('counts beforeEach and afterEach', () => {
    expect.assertions(3);
    expect(1).toBe(1);
  });
});

test('after afterAll', () => {
  expect.assertions(0);
});

test('without assertions', () => {
  expect.hasAssertions();
});
