/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/* eslint-disable jest/valid-expect */

const neverSettles = new Promise(() => {});

describe('afterAll', () => {
  afterAll(() => {
    expect(neverSettles).resolves.toBe('in afterAll');
  });

  test('before the hook', () => {});
});

describe('after an unfinished afterAll', () => {
  test('is not blamed', () => {});
});

describe('beforeAll', () => {
  beforeAll(() => {
    expect(neverSettles).resolves.toBe('in beforeAll');
    expect(Promise.resolve(1)).resolves.toBe(1);
  });

  test('needs the hook', () => {});
});

describe('beforeAll that throws', () => {
  beforeAll(() => {
    expect(neverSettles).resolves.toBe('before an error');
    throw new Error('hook failed');
  });

  test('gets only that error', () => {});
});

describe('beforeEach', () => {
  const later = ms =>
    new Promise(resolve => {
      setTimeout(resolve, ms, 1);
    });

  beforeEach(() => {
    expect(later(20)).resolves.toBe(1);
  });

  test('can finish it', async () => {
    expect.assertions(1);
    await later(100);
  });
});
