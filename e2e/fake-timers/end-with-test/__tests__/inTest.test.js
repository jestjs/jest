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

describe.each([
  ['on', () => {}],
  ['off', () => jest.useRealTimers()],
])('legacy fake timers that an earlier test left %s', (_, afterTest) => {
  const callback = jest.fn();

  afterEach(afterTest);

  test('schedule a callback and advance the clock', () => {
    jest.useFakeTimers({legacyFakeTimers: true});
    jest.advanceTimersByTime(100);
    setTimeout(callback, 1);
    expect(jest.now()).toBe(100);
  });

  test('leave neither the callback nor the time', () => {
    jest.useFakeTimers({legacyFakeTimers: true});
    expect(jest.now()).toBe(0);
    jest.runAllTimers();
    expect(callback).not.toHaveBeenCalled();
  });
});

describe.each([false, true])(
  'both kinds of fake timers, first with legacyFakeTimers: %s',
  legacyFakeTimers => {
    test('turned on in one test', () => {
      jest.useFakeTimers({legacyFakeTimers});
      jest.useFakeTimers({legacyFakeTimers: !legacyFakeTimers});
      expect(isFaking()).toBe(true);
    });

    test('are off in the next test', () => {
      expect(setTimeout).toBe(realSetTimeout);
    });
  },
);

describe('both kinds of fake timers, turned off in the test', () => {
  const realDate = Date;

  test.each([
    ['legacy, modern, legacy', [true, false, true]],
    ['modern, legacy', [false, true]],
  ])('%s', (_, kinds) => {
    for (const legacyFakeTimers of kinds) {
      jest.useFakeTimers({legacyFakeTimers});
    }
    jest.useRealTimers();
    expect(setTimeout).toBe(realSetTimeout);
    expect(Date).toBe(realDate);
  });

  test('stay off in the next test', () => {
    expect(setTimeout).toBe(realSetTimeout);
    expect(Date).toBe(realDate);
  });
});

describe('a test that mocks array methods', () => {
  test('mocks `filter`', () => {
    jest.useFakeTimers();
    jest.spyOn(Array.prototype, 'filter').mockReturnValue([42]);
  });

  test('has real timers in the next test', () => {
    jest.restoreAllMocks();
    expect(setTimeout).toBe(realSetTimeout);
  });
});

describe('legacy fake timers from beforeAll', () => {
  beforeAll(() => {
    jest.useFakeTimers({legacyFakeTimers: true});
    jest.advanceTimersByTime(100);
  });

  afterAll(() => {
    jest.useRealTimers();
  });

  test.each([1, 2])('keep their time in test %i', () => {
    expect(jest.now()).toBe(100);
  });
});
