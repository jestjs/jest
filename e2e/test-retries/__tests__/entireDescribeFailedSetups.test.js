/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

describe('failed setup', () => {
  let attempt = 0;

  jest.retryTimes(1, {entireDescribe: true});

  beforeAll(() => {
    attempt += 1;
    if (attempt === 1) {
      throw new Error('setup failed');
    }
  });

  test('first', () => {});

  test('second', () => {});

  describe('nested', () => {
    test('third', () => {});
  });
});

describe('failed setup, then a failed test', () => {
  let attempt = 0;

  jest.retryTimes(2, {entireDescribe: true});

  beforeAll(() => {
    attempt += 1;
    if (attempt === 1) {
      throw new Error('setup failed');
    }
  });

  test('stable', () => {});

  test('flaky', () => {
    expect(attempt).toBe(3);
  });
});
