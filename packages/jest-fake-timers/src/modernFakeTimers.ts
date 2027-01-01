/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  type FakeTimers as FakeTimerWithContext,
  type FakeMethod as FakeableAPI,
  type Clock as InstalledClock,
  type Config as SinonFakeTimersConfig,
  type TemporalDuration,
  type TemporalTimelike,
  withGlobal,
} from '@sinonjs/fake-timers';
import type {Config} from '@jest/types';
import {formatStackTrace} from 'jest-message-util';

// Not every environment has all of these, so a name that is missing in the
// current one is not a mistake.
const FAKEABLE_APIS: ReadonlySet<string> = new Set<Config.FakeableAPI>([
  'Date',
  'Intl',
  'Temporal',
  'cancelAnimationFrame',
  'cancelIdleCallback',
  'clearImmediate',
  'clearInterval',
  'clearTimeout',
  'hrtime',
  'nextTick',
  'performance',
  'queueMicrotask',
  'requestAnimationFrame',
  'requestIdleCallback',
  'setImmediate',
  'setInterval',
  'setTimeout',
]);

// Packages such as `undici` and `readable-stream` need these to make progress,
// so a test that awaits them would hang.
const REAL_UNLESS_LISTED: ReadonlySet<string> = new Set<Config.FakeableAPI>([
  'nextTick',
  'queueMicrotask',
]);

function assertFakeableNames({
  doNotFake,
  toFake,
}: Config.FakeTimersConfig): void {
  if (doNotFake !== undefined && toFake !== undefined) {
    throw new TypeError(
      'The `doNotFake` and `toFake` options of fake timers cannot be used together.',
    );
  }

  const option = toFake === undefined ? 'doNotFake' : 'toFake';
  const names = toFake === undefined ? doNotFake : toFake;
  if (names === undefined) {
    return;
  }
  if (!Array.isArray(names)) {
    throw new TypeError(
      `The \`${option}\` option of fake timers must be an array of names.`,
    );
  }

  for (const name of names) {
    if (!FAKEABLE_APIS.has(name)) {
      throw new TypeError(
        `The \`${option}\` option of fake timers has an unknown name "${name}". The names are ${[
          ...FAKEABLE_APIS,
        ].join(', ')}.`,
      );
    }
  }
}

export default class FakeTimers {
  private _clock!: InstalledClock;
  private readonly _config: Config.ProjectConfig;
  private _fakingTime: boolean;
  private readonly _global: typeof globalThis;
  private readonly _fakeTimers: FakeTimerWithContext;

  constructor({
    global,
    config,
  }: {
    global: typeof globalThis;
    config: Config.ProjectConfig;
  }) {
    this._global = global;
    this._config = config;

    this._fakingTime = false;
    this._fakeTimers = withGlobal(global);
  }

  clearAllTimers(): void {
    if (this._fakingTime) {
      this._clock.reset();
    }
  }

  dispose(): void {
    this.useRealTimers();
  }

  runAllTimers(): void {
    if (this._checkFakeTimers()) {
      this._clock.runAll();
    }
  }

  async runAllTimersAsync(): Promise<void> {
    if (this._checkFakeTimers()) {
      await this._clock.runAllAsync();
    }
  }

  runOnlyPendingTimers(): void {
    if (this._checkFakeTimers()) {
      this._clock.runToLast();
    }
  }

  async runOnlyPendingTimersAsync(): Promise<void> {
    if (this._checkFakeTimers()) {
      await this._clock.runToLastAsync();
    }
  }

  advanceTimersToNextTimer(steps = 1): void {
    if (this._checkFakeTimers()) {
      for (let i = steps; i > 0; i--) {
        this._clock.next();
        // Fire all timers at this point: https://github.com/sinonjs/fake-timers/issues/250
        this._clock.tick(0);

        if (this._clock.countTimers() === 0) {
          break;
        }
      }
    }
  }

  async advanceTimersToNextTimerAsync(steps = 1): Promise<void> {
    if (this._checkFakeTimers()) {
      for (let i = steps; i > 0; i--) {
        await this._clock.nextAsync();
        // Fire all timers at this point: https://github.com/sinonjs/fake-timers/issues/250
        await this._clock.tickAsync(0);

        if (this._clock.countTimers() === 0) {
          break;
        }
      }
    }
  }

  advanceTimersByTime(msToRun: number | TemporalDuration): void {
    if (this._checkFakeTimers()) {
      // TODO: pass msToRun directly once https://github.com/sinonjs/fake-timers/pull/574 is published
      this._clock.tick(
        typeof msToRun === 'number'
          ? msToRun
          : msToRun.total({unit: 'millisecond'}),
      );
    }
  }

  async advanceTimersByTimeAsync(
    msToRun: number | TemporalDuration,
  ): Promise<void> {
    if (this._checkFakeTimers()) {
      // TODO: pass msToRun directly once https://github.com/sinonjs/fake-timers/pull/574 is published
      await this._clock.tickAsync(
        typeof msToRun === 'number'
          ? msToRun
          : msToRun.total({unit: 'millisecond'}),
      );
    }
  }

  advanceTimersToNextFrame(): void {
    if (this._checkFakeTimers()) {
      this._clock.runToFrame();
    }
  }

  runAllTicks(): void {
    if (this._checkFakeTimers()) {
      this._clock.runMicrotasks();
    }
  }

  useRealTimers(): void {
    if (!this._fakingTime) {
      return;
    }

    this._clock.uninstall();
    this._fakingTime = false;
  }

  useFakeTimers(fakeTimersConfig?: Config.FakeTimersConfig): void {
    const options = this._mergeWithProjectConfig(fakeTimersConfig);

    // Checked first, so an error doesn't remove the current clock.
    assertFakeableNames(options);

    if (this._fakingTime) {
      this._clock.uninstall();
    }

    this._clock = this._fakeTimers.install(
      this._toSinonFakeTimersConfig(options),
    );

    this._fakingTime = true;
  }

  reset(): void {
    if (!this._checkFakeTimers()) {
      return;
    }

    const {now} = this._clock;
    this._clock.reset();
    this._clock.setSystemTime(now);
  }

  setSystemTime(now?: number | Date | TemporalTimelike): void {
    if (this._checkFakeTimers()) {
      this._clock.setSystemTime(now);
    }
  }

  setTimerTickMode(tickModeConfig: {
    mode: 'interval' | 'manual' | 'nextAsync';
    delta?: number;
  }): void {
    if (this._checkFakeTimers()) {
      this._clock.setTickMode(tickModeConfig);
    }
  }

  getRealSystemTime(): number {
    return Date.now();
  }

  now(): number {
    if (this._fakingTime) {
      return this._clock.now;
    }
    return Date.now();
  }

  getTimerCount(): number {
    if (this._checkFakeTimers()) {
      return this._clock.countTimers();
    }

    return 0;
  }

  private _checkFakeTimers() {
    if (!this._fakingTime) {
      this._global.console.warn(
        'A function to advance timers was called but the timers APIs are not replaced ' +
          'with fake timers. Call `jest.useFakeTimers()` in this test file or enable ' +
          "fake timers for all tests by setting 'fakeTimers': {'enableGlobally': true} " +
          `in Jest configuration file.\nStack Trace:\n${formatStackTrace(
            // eslint-disable-next-line unicorn/error-message
            new Error().stack!,
            this._config,
            {noStackTrace: false},
          )}`,
      );
    }

    return this._fakingTime;
  }

  private _mergeWithProjectConfig(
    fakeTimersConfig: Config.FakeTimersConfig = {},
  ): Config.FakeTimersConfig {
    const options = {
      ...this._config.fakeTimers,
      ...fakeTimersConfig,
    } as Config.FakeTimersConfig;

    // Either list replaces the one from the project config.
    if (
      fakeTimersConfig.doNotFake !== undefined ||
      fakeTimersConfig.toFake !== undefined
    ) {
      options.doNotFake = fakeTimersConfig.doNotFake;
      options.toFake = fakeTimersConfig.toFake;
    }

    return options;
  }

  private _toSinonFakeTimersConfig(
    fakeTimersConfig: Config.FakeTimersConfig,
  ): SinonFakeTimersConfig {
    const advanceTimeDelta =
      typeof fakeTimersConfig.advanceTimers === 'number'
        ? fakeTimersConfig.advanceTimers
        : undefined;

    const {doNotFake, toFake} = fakeTimersConfig;
    // Not `includes`, since a test can mock the methods of its arrays.
    const names = new Set<FakeableAPI>(toFake ?? doNotFake);
    const isFaked = (name: FakeableAPI) => {
      // `Intl` formats the current time by default, so it follows `Date`.
      const isListed =
        names.has(name) || (name === 'Intl' && names.has('Date'));

      return toFake ? isListed : !isListed && !REAL_UNLESS_LISTED.has(name);
    };

    return {
      advanceTimeDelta,
      loopLimit: fakeTimersConfig.timerLimit || 100_000,
      now: fakeTimersConfig.now ?? Date.now(),
      shouldAdvanceTime: Boolean(fakeTimersConfig.advanceTimers),
      shouldClearNativeTimers: true,
      // An empty `toFake` list would fake every API.
      toNotFake: (
        Object.keys(this._fakeTimers.timers) as Array<FakeableAPI>
      ).filter(name => !isFaked(name)),
    };
  }
}
