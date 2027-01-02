/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {ImportTimer} from '../ImportTimer';

// The timer keeps the original `performance.now`, so the tests can't mock it.
const now = performance.now.bind(performance);
const wait = (milliseconds: number) => {
  const end = now() + milliseconds;
  while (now() <= end);
};

describe('ImportTimer', () => {
  test('separates the time of a module from the time of its imports', () => {
    const timer = new ImportTimer();

    const result = timer.time('/parent.js', () => {
      timer.time('/a.js', () => wait(20));
      timer.time('/b.js', () => wait(20));
      return 'exports';
    });
    timer.time('/sibling.js', () => wait(5));

    const durations = timer.getDurations();
    const {
      '/a.js': a,
      '/b.js': b,
      '/parent.js': parent,
      '/sibling.js': sibling,
    } = durations;
    expect(result).toBe('exports');
    expect(Object.keys(durations)).toHaveLength(4);
    expect(a.selfTime).toBe(a.totalTime);
    expect(a.totalTime).toBeGreaterThanOrEqual(19);
    expect(parent.totalTime).toBeGreaterThanOrEqual(38);
    expect(parent.selfTime).toBeCloseTo(
      parent.totalTime - a.totalTime - b.totalTime,
    );
    expect(sibling.selfTime).toBe(sibling.totalTime);
  });

  test('sums the loads of the same module', () => {
    const timer = new ImportTimer();

    timer.time('/a.js', () => wait(10));
    timer.time('/a.js', () => wait(10));

    const {count, selfTime, totalTime} = timer.getDurations()['/a.js'];
    expect(count).toBe(2);
    expect(selfTime).toBe(totalTime);
    expect(totalTime).toBeGreaterThanOrEqual(18);
  });

  test('keeps the time of a module that throws, but does not count it', () => {
    const timer = new ImportTimer();
    const error = new Error('failed');

    timer.time('/parent.js', () => {
      expect(() =>
        timer.time('/a.js', () => {
          wait(10);
          throw error;
        }),
      ).toThrow(error);
    });

    const {'/a.js': a, '/parent.js': parent} = timer.getDurations();
    expect(a.count).toBe(0);
    expect(a.totalTime).toBeGreaterThanOrEqual(9);
    expect(parent.count).toBe(1);
    expect(parent.selfTime).toBeCloseTo(parent.totalTime - a.totalTime);
  });

  test('includes a nested load of the same module once', () => {
    const timer = new ImportTimer();

    timer.time('/a.js', () => {
      wait(5);
      timer.time('/b.js', () => {
        timer.time('/a.js', () => wait(10));
      });
    });
    timer.time('/a.js', () => wait(5));

    const {'/a.js': a, '/b.js': b} = timer.getDurations();
    expect(a.count).toBe(3);
    expect(a.totalTime).toBeCloseTo(a.selfTime + b.selfTime);
    expect(b.totalTime).toBeGreaterThanOrEqual(9);
  });

  test('is not affected by a mocked clock', () => {
    const spy = jest.spyOn(performance, 'now').mockReturnValue(0);
    const timer = new ImportTimer();

    timer.time('/a.js', () => wait(5));
    spy.mockRestore();

    expect(timer.getDurations()['/a.js'].totalTime).toBeGreaterThan(0);
  });
});
