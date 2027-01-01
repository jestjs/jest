/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as nativeTimersPromises from 'node:timers/promises';
import type {
  Clock as InstalledClock,
  NodeImmediate,
  TimerId,
} from '@sinonjs/fake-timers';

/**
 * `timers/promises` APIs that fake timers can drive. `scheduler.yield` stays
 * real: it only hands control back to the event loop.
 */
export type FakeableTimersPromisesAPI =
  'setImmediate' | 'setInterval' | 'setTimeout';

export type TimersPromisesModule = typeof nativeTimersPromises;

type FakeClockLookup = (
  api: FakeableTimersPromisesAPI,
) => InstalledClock | undefined;

interface AbortableOptions {
  ref?: boolean;
  signal?: AbortSignal | undefined;
}

const nativeScheduler = nativeTimersPromises.scheduler;

// Node rejects with an `AbortError` that keeps the signal's reason as `cause`,
// rather than rejecting with the reason itself.
const abortError = (signal: AbortSignal): Error => {
  const error = new Error('The operation was aborted', {cause: signal.reason});
  error.name = 'AbortError';
  (error as NodeJS.ErrnoException).code = 'ABORT_ERR';
  return error;
};

// Timers are numbers without `unref` when the global object is a browser window.
const unrefTimer = (timer: TimerId): void => {
  (timer as unknown as {unref?: () => void}).unref?.();
};

const createFakeTimer = <T>(
  clock: InstalledClock,
  api: 'setImmediate' | 'setTimeout',
  delay: number,
  value: T,
  options: AbortableOptions,
): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const {signal} = options;

    if (signal?.aborted === true) {
      reject(abortError(signal));
      return;
    }

    const onTimer = () => {
      signal?.removeEventListener('abort', onAbort);
      resolve(value);
    };

    const onAbort = () => {
      if (api === 'setImmediate') {
        clock.clearImmediate(timer as NodeImmediate);
      } else {
        clock.clearTimeout(timer);
      }
      reject(abortError(signal!));
    };

    const timer: TimerId =
      api === 'setImmediate'
        ? clock.setImmediate(onTimer)
        : clock.setTimeout(onTimer, delay);

    signal?.addEventListener('abort', onAbort, {once: true});

    if (options.ref === false) {
      unrefTimer(timer);
    }
  });

// Like in Node, the timer starts with the first `next()` call, and ticks that
// nobody waited for are kept and yielded later.
async function* createFakeInterval<T>(
  clock: InstalledClock,
  delay: number,
  value: T,
  options: AbortableOptions,
): NodeJS.AsyncIterator<T> {
  const {ref, signal} = options;

  if (signal?.aborted === true) {
    throw abortError(signal);
  }

  let pendingTicks = 0;
  let wakeConsumer: (() => void) | undefined;

  const timer = clock.setInterval(() => {
    pendingTicks++;
    wakeConsumer?.();
  }, delay);

  const onAbort = () => {
    clock.clearInterval(timer);
    wakeConsumer?.();
  };

  signal?.addEventListener('abort', onAbort, {once: true});

  if (ref === false) {
    unrefTimer(timer);
  }

  try {
    while (!signal?.aborted) {
      if (pendingTicks === 0) {
        const {promise, resolve} = Promise.withResolvers<void>();
        wakeConsumer = resolve;
        await promise;
      }
      for (; pendingTicks > 0; pendingTicks--) {
        yield value;
      }
    }
    throw abortError(signal);
  } finally {
    clock.clearInterval(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

/**
 * Builds a `timers/promises` module whose functions resolve on the fake clock
 * while fake timers are installed, and call straight through to Node's own
 * implementation otherwise.
 *
 * The functions dispatch when they are *called*, not when this module is
 * built, so `import * as timersPromises from 'node:timers/promises'` at the
 * top of a test file still follows `jest.useFakeTimers()` called later on.
 */
export const createTimersPromises = (
  getFakeClock: FakeClockLookup,
): TimersPromisesModule => {
  const setTimeout = <T>(
    delay?: number,
    value?: T,
    options: AbortableOptions = {},
  ): Promise<T> => {
    const clock = getFakeClock('setTimeout');

    return clock === undefined
      ? nativeTimersPromises.setTimeout(delay, value, options)
      : createFakeTimer(clock, 'setTimeout', delay ?? 1, value as T, options);
  };

  const setImmediate = <T>(
    value?: T,
    options: AbortableOptions = {},
  ): Promise<T> => {
    const clock = getFakeClock('setImmediate');

    return clock === undefined
      ? nativeTimersPromises.setImmediate(value, options)
      : createFakeTimer(clock, 'setImmediate', 0, value as T, options);
  };

  const setInterval = <T>(
    delay?: number,
    value?: T,
    options: AbortableOptions = {},
  ): NodeJS.AsyncIterator<T> => {
    const clock = getFakeClock('setInterval');

    return clock === undefined
      ? nativeTimersPromises.setInterval(delay, value, options)
      : createFakeInterval(clock, delay ?? 1, value as T, options);
  };

  class Scheduler {
    yield(): Promise<void> {
      return nativeScheduler.yield();
    }

    wait(delay?: number, options?: AbortableOptions): Promise<void> {
      const clock = getFakeClock('setTimeout');

      return clock === undefined
        ? nativeScheduler.wait(delay ?? 1, options)
        : createFakeTimer(
            clock,
            'setTimeout',
            delay ?? 1,
            undefined,
            options ?? {},
          );
    }
  }

  return {
    scheduler: new Scheduler(),
    setImmediate,
    setInterval,
    setTimeout,
  };
};
