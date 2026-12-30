/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

expect(1).toBe(1);

describe('hook with its own count', () => {
  beforeAll(() => {
    expect.assertions(1);
    expect(1).toBe(1);
  });

  test('has no assertions', () => {});
});

describe('hook that lacks an assertion', () => {
  beforeAll(() => {
    expect.assertions(1);
  });

  test('has one assertion', () => {
    expect(1).toBe(1);
  });
});

describe('hook without any assertion', () => {
  beforeAll(() => {
    expect.hasAssertions();
  });

  test('has an assertion', () => {
    expect(1).toBe(1);
  });
});

describe('hook that fails both checks', () => {
  beforeAll(() => {
    expect.assertions(1);
    expect.hasAssertions();
  });

  test('shows both errors', () => {});
});

describe('two hooks', () => {
  beforeAll(() => {
    expect(1).toBe(1);
  });

  beforeAll(() => {
    expect.assertions(0);
  });

  test('second hook starts at zero', () => {});
});

describe('hook that throws', () => {
  beforeAll(() => {
    expect.assertions(1);
    throw new Error('from the hook');
  });

  test('shows only the error', () => {});
});

test('after the hook that throws', () => {});
