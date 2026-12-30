/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

'use strict';

const realSetTimeout = setTimeout;
const isFaking = () => setTimeout !== realSetTimeout;

describe.each([false, true])('legacyFakeTimers: %s', legacyFakeTimers => {
  test('turned on in a test', () => {
    jest.useFakeTimers({legacyFakeTimers});
    expect(isFaking()).toBe(true);
  });

  test('are off in the next test', () => {
    expect(isFaking()).toBe(false);
  });

  describe('turned on in beforeEach', () => {
    const inAfterEach = [];

    beforeEach(() => {
      jest.useFakeTimers({legacyFakeTimers});
    });

    afterEach(() => {
      inAfterEach.push(isFaking());
    });

    test('first', () => {
      expect(isFaking()).toBe(true);
    });

    test('are still on in afterEach', () => {
      expect(inAfterEach).toEqual([true]);
      expect(isFaking()).toBe(true);
    });
  });

  test('are off after a describe block with beforeEach', () => {
    expect(isFaking()).toBe(false);
  });

  describe('turned on in beforeAll', () => {
    beforeAll(() => {
      jest.useFakeTimers({legacyFakeTimers});
    });

    afterAll(() => {
      jest.useRealTimers();
    });

    test('first', () => {
      expect(isFaking()).toBe(true);
      jest.useFakeTimers({legacyFakeTimers});
    });

    test('stay on for every test', () => {
      expect(isFaking()).toBe(true);
    });
  });
});
