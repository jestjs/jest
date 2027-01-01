/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 */

import {makeProjectConfig} from '@jest/test-utils';
import type {Config} from '@jest/types';
import type {TemporalDuration} from '@sinonjs/fake-timers';
import FakeTimers from '../modernFakeTimers';

describe('FakeTimers', () => {
  describe('construction', () => {
    it('installs setTimeout mock', () => {
      const global = {
        Date,
        clearInterval,
        clearTimeout,
        process,
        setInterval,
        setTimeout,
      } as unknown as typeof globalThis;
      const timers = new FakeTimers({config: makeProjectConfig(), global});
      timers.useFakeTimers();
      expect(global.setTimeout).toBeDefined();
    });

    it('installs clearTimeout mock', () => {
      const global = {
        Date,
        clearInterval,
        clearTimeout,
        process,
        setInterval,
        setTimeout,
      } as unknown as typeof globalThis;
      const timers = new FakeTimers({config: makeProjectConfig(), global});
      timers.useFakeTimers();
      expect(global.clearTimeout).toBeDefined();
    });

    it('installs setInterval mock', () => {
      const global = {
        Date,
        clearInterval,
        clearTimeout,
        process,
        setInterval,
        setTimeout,
      } as unknown as typeof globalThis;
      const timers = new FakeTimers({config: makeProjectConfig(), global});
      timers.useFakeTimers();
      expect(global.setInterval).toBeDefined();
    });

    it('installs clearInterval mock', () => {
      const global = {
        Date,
        clearInterval,
        clearTimeout,
        process,
        setInterval,
        setTimeout,
      } as unknown as typeof globalThis;
      const timers = new FakeTimers({config: makeProjectConfig(), global});
      timers.useFakeTimers();
      expect(global.clearInterval).toBeDefined();
    });

    it('mocks process.nextTick if `toFake` lists it', () => {
      const origNextTick = () => {};
      const global = {
        Date,
        clearInterval,
        clearTimeout,
        process: {nextTick: origNextTick},
        setInterval,
        setTimeout,
      } as unknown as typeof globalThis;
      const timers = new FakeTimers({config: makeProjectConfig(), global});
      timers.useFakeTimers({toFake: ['nextTick']});
      expect(global.process.nextTick).not.toBe(origNextTick);
    });

    it('mocks setImmediate if it exists on global', () => {
      const origSetImmediate = () => {};
      const global = {
        Date,
        clearInterval,
        clearTimeout,
        process,
        setImmediate: origSetImmediate,
        setInterval,
        setTimeout,
      } as unknown as typeof globalThis;
      const timers = new FakeTimers({config: makeProjectConfig(), global});
      timers.useFakeTimers();
      expect(global.setImmediate).not.toBe(origSetImmediate);
    });

    it('mocks clearImmediate if setImmediate is on global', () => {
      const origSetImmediate = () => {};
      const origClearImmediate = () => {};
      const global = {
        Date,
        clearImmediate: origClearImmediate,
        clearInterval,
        clearTimeout,
        process,
        setImmediate: origSetImmediate,
        setInterval,
        setTimeout,
      } as unknown as typeof globalThis;
      const timers = new FakeTimers({config: makeProjectConfig(), global});
      timers.useFakeTimers();
      expect(global.clearImmediate).not.toBe(origClearImmediate);
    });

    it('mocks requestAnimationFrame if it exists on global', () => {
      const global = {
        Date,
        clearInterval,
        clearTimeout,
        requestAnimationFrame: () => -1,
        setInterval,
        setTimeout,
      } as unknown as typeof globalThis;
      const timers = new FakeTimers({config: makeProjectConfig(), global});
      timers.useFakeTimers();
      expect(global.requestAnimationFrame).toBeDefined();
    });

    it('mocks cancelAnimationFrame if it exists on global', () => {
      const global = {
        Date,
        cancelAnimationFrame: () => {},
        clearInterval,
        clearTimeout,
        setInterval,
        setTimeout,
      } as unknown as typeof globalThis;
      const timers = new FakeTimers({config: makeProjectConfig(), global});
      timers.useFakeTimers();
      expect(global.cancelAnimationFrame).toBeDefined();
    });
  });

  describe('runAllTicks', () => {
    it('runs all ticks, in order', () => {
      const global = {
        Date,
        clearInterval,
        clearTimeout,
        process: {nextTick: () => {}},
        setInterval,
        setTimeout,
      } as unknown as typeof globalThis;

      const timers = new FakeTimers({config: makeProjectConfig(), global});
      timers.useFakeTimers({toFake: ['nextTick']});

      const runOrder: Array<string> = [];
      const mock1 = jest.fn(() => runOrder.push('mock1'));
      const mock2 = jest.fn(() => runOrder.push('mock2'));

      global.process.nextTick(mock1);
      global.process.nextTick(mock2);

      expect(mock1).toHaveBeenCalledTimes(0);
      expect(mock2).toHaveBeenCalledTimes(0);

      timers.runAllTicks();

      expect(mock1).toHaveBeenCalledTimes(1);
      expect(mock2).toHaveBeenCalledTimes(1);
      expect(runOrder).toEqual(['mock1', 'mock2']);
    });

    it('does nothing when no ticks have been scheduled', () => {
      const nextTick = jest.fn();
      const global = {
        Date,
        clearInterval,
        clearTimeout,
        process: {nextTick},
        setInterval,
        setTimeout,
      } as unknown as typeof globalThis;

      const timers = new FakeTimers({config: makeProjectConfig(), global});
      timers.useFakeTimers({toFake: ['nextTick']});
      timers.runAllTicks();

      expect(nextTick).toHaveBeenCalledTimes(0);
    });

    it('only runs a scheduled callback once', () => {
      const global = {
        Date,
        clearInterval,
        clearTimeout,
        process: {nextTick: () => {}},
        setInterval,
        setTimeout,
      } as unknown as typeof globalThis;

      const timers = new FakeTimers({config: makeProjectConfig(), global});
      timers.useFakeTimers({toFake: ['nextTick']});

      const mock1 = jest.fn();
      global.process.nextTick(mock1);
      expect(mock1).toHaveBeenCalledTimes(0);

      timers.runAllTicks();
      expect(mock1).toHaveBeenCalledTimes(1);

      timers.runAllTicks();
      expect(mock1).toHaveBeenCalledTimes(1);
    });

    it('throws before allowing infinite recursion', () => {
      const global = {
        Date,
        clearInterval,
        clearTimeout,
        process: {nextTick: () => {}},
        setInterval,
        setTimeout,
      } as unknown as typeof globalThis;

      const timers = new FakeTimers({
        config: makeProjectConfig({fakeTimers: {timerLimit: 100}}),
        global,
      });

      timers.useFakeTimers({toFake: ['nextTick']});

      global.process.nextTick(function infinitelyRecursingCallback() {
        global.process.nextTick(infinitelyRecursingCallback);
      });

      expect(() => {
        timers.runAllTicks();
      }).toThrow(
        'Aborting after running 100 timers, assuming an infinite loop!',
      );
    });
  });

  describe('runAllTimers', () => {
    it('runs all timers in order', () => {
      const global = {
        Date,
        clearInterval,
        clearTimeout,
        process,
        setInterval,
        setTimeout,
      } as unknown as typeof globalThis;
      const timers = new FakeTimers({config: makeProjectConfig(), global});
      timers.useFakeTimers();

      const runOrder: Array<string> = [];
      const mock1 = jest.fn(() => runOrder.push('mock1'));
      const mock2 = jest.fn(() => runOrder.push('mock2'));
      const mock3 = jest.fn(() => runOrder.push('mock3'));
      const mock4 = jest.fn(() => runOrder.push('mock4'));
      const mock5 = jest.fn(() => runOrder.push('mock5'));
      const mock6 = jest.fn(() => runOrder.push('mock6'));

      global.setTimeout(mock1, 100);
      global.setTimeout(mock2, NaN);
      global.setTimeout(mock3, 0);
      const intervalHandler = global.setInterval(() => {
        mock4();
        global.clearInterval(intervalHandler);
      }, 200);
      global.setTimeout(mock5, Infinity);
      global.setTimeout(mock6, -Infinity);

      timers.runAllTimers();
      expect(runOrder).toEqual([
        'mock2',
        'mock3',
        'mock5',
        'mock6',
        'mock1',
        'mock4',
      ]);
    });

    it('warns when trying to advance timers while real timers are used', () => {
      const consoleWarnSpy = jest
        .spyOn(console, 'warn')
        .mockImplementation(() => {
          // nothing
        });
      const timers = new FakeTimers({
        config: makeProjectConfig({rootDir: __dirname}),
        global: globalThis,
      });
      timers.runAllTimers();
      expect(
        consoleWarnSpy.mock.calls[0][0].split('\nStack Trace', 1)[0],
      ).toMatchSnapshot();
      consoleWarnSpy.mockRestore();
      timers.useRealTimers();
    });

    it('does nothing when no timers have been scheduled', () => {
      const nativeSetTimeout = jest.fn();
      const global = {
        Date,
        clearInterval,
        clearTimeout,
        process,
        setInterval: nativeSetTimeout,
        setTimeout: nativeSetTimeout,
      } as unknown as typeof globalThis;

      const timers = new FakeTimers({config: makeProjectConfig(), global});
      timers.useFakeTimers();
      timers.runAllTimers();
    });

    it('only runs a setTimeout callback once (ever)', () => {
      const global = {
        Date,
        clearInterval,
        clearTimeout,
        process,
        setInterval,
        setTimeout,
      } as unknown as typeof globalThis;
      const timers = new FakeTimers({config: makeProjectConfig(), global});
      timers.useFakeTimers();

      const fn = jest.fn();
      global.setTimeout(fn, 0);
      expect(fn).toHaveBeenCalledTimes(0);

      timers.runAllTimers();
      expect(fn).toHaveBeenCalledTimes(1);

      timers.runAllTimers();
      expect(fn).toHaveBeenCalledTimes(1);
    });

    it('runs callbacks with arguments after the interval', () => {
      const global = {
        Date,
        clearInterval,
        clearTimeout,
        process,
        setInterval,
        setTimeout,
      } as unknown as typeof globalThis;
      const timers = new FakeTimers({config: makeProjectConfig(), global});
      timers.useFakeTimers();

      const fn = jest.fn();
      global.setTimeout(fn, 0, 'mockArg1', 'mockArg2');

      timers.runAllTimers();
      expect(fn).toHaveBeenCalledTimes(1);
      expect(fn).toHaveBeenCalledWith('mockArg1', 'mockArg2');
    });

    it("doesn't pass the callback to native setTimeout", () => {
      const nativeSetTimeout = jest.fn();

      const global = {
        Date,
        clearInterval,
        clearTimeout,
        process,
        setInterval: nativeSetTimeout,
        setTimeout: nativeSetTimeout,
      } as unknown as typeof globalThis;

      const timers = new FakeTimers({config: makeProjectConfig(), global});
      // @sinonjs/fake-timers uses `setTimeout` during init to figure out if it's in Node or
      // browser env. So clear its calls before we install them into the env
      nativeSetTimeout.mockClear();
      timers.useFakeTimers();

      const mock1 = jest.fn();
      global.setTimeout(mock1, 0);

      timers.runAllTimers();
      expect(mock1).toHaveBeenCalledTimes(1);
      expect(nativeSetTimeout).toHaveBeenCalledTimes(0);
    });

    it('throws before allowing infinite recursion', () => {
      const global = {
        Date,
        clearInterval,
        clearTimeout,
        process,
        setInterval,
        setTimeout,
      } as unknown as typeof globalThis;
      const timers = new FakeTimers({
        config: makeProjectConfig({fakeTimers: {timerLimit: 1000}}),
        global,
      });
      timers.useFakeTimers();

      global.setTimeout(function infinitelyRecursingCallback() {
        global.setTimeout(infinitelyRecursingCallback, 0);
      }, 0);

      expect(() => {
        timers.runAllTimers();
      }).toThrow(
        new Error(
          'Aborting after running 1000 timers, assuming an infinite loop!',
        ),
      );
    });

    it('also clears ticks', () => {
      const global = {
        Date,
        clearInterval,
        clearTimeout,
        process: {nextTick: () => {}},
        setInterval,
        setTimeout,
      } as unknown as typeof globalThis;
      const timers = new FakeTimers({config: makeProjectConfig(), global});
      timers.useFakeTimers({toFake: ['nextTick', 'setTimeout']});

      const fn = jest.fn();
      global.setTimeout(() => {
        global.process.nextTick(fn);
      }, 0);
      expect(fn).toHaveBeenCalledTimes(0);

      timers.runAllTimers();
      expect(fn).toHaveBeenCalledTimes(1);
    });
  });

  describe('advanceTimersByTime', () => {
    it('runs timers in order', () => {
      const global = {
        Date,
        clearInterval,
        clearTimeout,
        process,
        setInterval,
        setTimeout,
      } as unknown as typeof globalThis;
      const timers = new FakeTimers({config: makeProjectConfig(), global});
      timers.useFakeTimers();

      const runOrder: Array<string> = [];
      const mock1 = jest.fn(() => runOrder.push('mock1'));
      const mock2 = jest.fn(() => runOrder.push('mock2'));
      const mock3 = jest.fn(() => runOrder.push('mock3'));
      const mock4 = jest.fn(() => runOrder.push('mock4'));

      global.setTimeout(mock1, 100);
      global.setTimeout(mock2, 0);
      global.setTimeout(mock3, 0);
      global.setInterval(() => {
        mock4();
      }, 200);

      // Move forward to t=50
      timers.advanceTimersByTime(50);
      expect(runOrder).toEqual(['mock2', 'mock3']);

      // Move forward to t=60
      timers.advanceTimersByTime(10);
      expect(runOrder).toEqual(['mock2', 'mock3']);

      // Move forward to t=100
      timers.advanceTimersByTime(40);
      expect(runOrder).toEqual(['mock2', 'mock3', 'mock1']);

      // Move forward to t=200
      timers.advanceTimersByTime(100);
      expect(runOrder).toEqual(['mock2', 'mock3', 'mock1', 'mock4']);

      // Move forward to t=400
      timers.advanceTimersByTime(200);
      expect(runOrder).toEqual(['mock2', 'mock3', 'mock1', 'mock4', 'mock4']);
    });

    it('does nothing when no timers have been scheduled', () => {
      const global = {
        Date,
        clearInterval,
        clearTimeout,
        process,
        setInterval,
        setTimeout,
      } as unknown as typeof globalThis;
      const timers = new FakeTimers({config: makeProjectConfig(), global});
      timers.useFakeTimers();

      timers.advanceTimersByTime(100);
    });
  });

  describe('advanceTimersToNextTimer', () => {
    it('runs timers in order', () => {
      const global = {
        Date,
        clearInterval,
        clearTimeout,
        process,
        setInterval,
        setTimeout,
      } as unknown as typeof globalThis;
      const timers = new FakeTimers({config: makeProjectConfig(), global});
      timers.useFakeTimers();

      const runOrder: Array<string> = [];
      const mock1 = jest.fn(() => runOrder.push('mock1'));
      const mock2 = jest.fn(() => runOrder.push('mock2'));
      const mock3 = jest.fn(() => runOrder.push('mock3'));
      const mock4 = jest.fn(() => runOrder.push('mock4'));

      global.setTimeout(mock1, 100);
      global.setTimeout(mock2, 0);
      global.setTimeout(mock3, 0);
      global.setInterval(() => {
        mock4();
      }, 200);

      timers.advanceTimersToNextTimer();
      // Move forward to t=0
      expect(runOrder).toEqual(['mock2', 'mock3']);

      timers.advanceTimersToNextTimer();
      // Move forward to t=100
      expect(runOrder).toEqual(['mock2', 'mock3', 'mock1']);

      timers.advanceTimersToNextTimer();
      // Move forward to t=200
      expect(runOrder).toEqual(['mock2', 'mock3', 'mock1', 'mock4']);

      timers.advanceTimersToNextTimer();
      // Move forward to t=400
      expect(runOrder).toEqual(['mock2', 'mock3', 'mock1', 'mock4', 'mock4']);
    });

    it('run correct amount of steps', () => {
      const global = {
        Date,
        clearInterval,
        clearTimeout,
        process,
        setInterval,
        setTimeout,
      } as unknown as typeof globalThis;
      const timers = new FakeTimers({config: makeProjectConfig(), global});
      timers.useFakeTimers();

      const runOrder: Array<string> = [];
      const mock1 = jest.fn(() => runOrder.push('mock1'));
      const mock2 = jest.fn(() => runOrder.push('mock2'));
      const mock3 = jest.fn(() => runOrder.push('mock3'));
      const mock4 = jest.fn(() => runOrder.push('mock4'));

      global.setTimeout(mock1, 100);
      global.setTimeout(mock2, 0);
      global.setTimeout(mock3, 0);
      global.setInterval(() => {
        mock4();
      }, 200);

      // Move forward to t=100
      timers.advanceTimersToNextTimer(2);
      expect(runOrder).toEqual(['mock2', 'mock3', 'mock1']);

      // Move forward to t=600
      timers.advanceTimersToNextTimer(3);
      expect(runOrder).toEqual([
        'mock2',
        'mock3',
        'mock1',
        'mock4',
        'mock4',
        'mock4',
      ]);
    });

    it('setTimeout inside setTimeout', () => {
      const global = {
        Date,
        clearInterval,
        clearTimeout,
        process,
        setInterval,
        setTimeout,
      } as unknown as typeof globalThis;
      const timers = new FakeTimers({config: makeProjectConfig(), global});
      timers.useFakeTimers();

      const runOrder: Array<string> = [];
      const mock1 = jest.fn(() => runOrder.push('mock1'));
      const mock2 = jest.fn(() => runOrder.push('mock2'));
      const mock3 = jest.fn(() => runOrder.push('mock3'));
      const mock4 = jest.fn(() => runOrder.push('mock4'));

      global.setTimeout(mock1, 0);
      global.setTimeout(() => {
        mock2();
        global.setTimeout(mock3, 50);
      }, 25);
      global.setTimeout(mock4, 100);

      // Move forward to t=75
      timers.advanceTimersToNextTimer(3);
      expect(runOrder).toEqual(['mock1', 'mock2', 'mock3']);
    });

    it('does nothing when no timers have been scheduled', () => {
      const global = {
        Date,
        clearInterval,
        clearTimeout,
        process,
        setInterval,
        setTimeout,
      } as unknown as typeof globalThis;
      const timers = new FakeTimers({config: makeProjectConfig(), global});
      timers.useFakeTimers();

      timers.advanceTimersToNextTimer();
    });
  });

  describe('advanceTimersToNextFrame', () => {
    it('runs scheduled animation frame callbacks in order', () => {
      const global = {
        Date,
        clearInterval,
        clearTimeout,
        process,
        requestAnimationFrame: () => -1,
        setInterval,
        setTimeout,
      } as unknown as typeof globalThis;

      const timers = new FakeTimers({config: makeProjectConfig(), global});
      timers.useFakeTimers();

      const runOrder: Array<string> = [];
      const mock1 = jest.fn(() => runOrder.push('mock1'));
      const mock2 = jest.fn(() => runOrder.push('mock2'));
      const mock3 = jest.fn(() => runOrder.push('mock3'));

      global.requestAnimationFrame(mock1);
      global.requestAnimationFrame(mock2);
      global.requestAnimationFrame(mock3);

      timers.advanceTimersToNextFrame();

      expect(runOrder).toEqual(['mock1', 'mock2', 'mock3']);
    });

    it('should only run currently scheduled animation frame callbacks', () => {
      const global = {
        Date,
        clearInterval,
        clearTimeout,
        process,
        requestAnimationFrame: () => -1,
        setInterval,
        setTimeout,
      } as unknown as typeof globalThis;

      const timers = new FakeTimers({config: makeProjectConfig(), global});
      timers.useFakeTimers();

      const runOrder: Array<string> = [];
      function run() {
        runOrder.push('first-frame');

        // scheduling another animation frame in the first frame
        global.requestAnimationFrame(() => runOrder.push('second-frame'));
      }

      global.requestAnimationFrame(run);

      // only the first frame should be executed
      timers.advanceTimersToNextFrame();

      expect(runOrder).toEqual(['first-frame']);

      timers.advanceTimersToNextFrame();

      expect(runOrder).toEqual(['first-frame', 'second-frame']);
    });

    it('should allow cancelling of scheduled animation frame callbacks', () => {
      const global = {
        Date,
        cancelAnimationFrame: () => {},
        clearInterval,
        clearTimeout,
        process,
        requestAnimationFrame: () => -1,
        setInterval,
        setTimeout,
      } as unknown as typeof globalThis;

      const timers = new FakeTimers({config: makeProjectConfig(), global});
      const callback = jest.fn();
      timers.useFakeTimers();

      const timerId = global.requestAnimationFrame(callback);
      global.cancelAnimationFrame(timerId);

      timers.advanceTimersToNextFrame();

      expect(callback).not.toHaveBeenCalled();
    });

    it('should only advance as much time is needed to get to the next frame', () => {
      const global = {
        Date,
        cancelAnimationFrame: () => {},
        clearInterval,
        clearTimeout,
        process,
        requestAnimationFrame: () => -1,
        setInterval,
        setTimeout,
      } as unknown as typeof globalThis;

      const timers = new FakeTimers({config: makeProjectConfig(), global});
      timers.useFakeTimers();

      const runOrder: Array<string> = [];
      const start = global.Date.now();

      const callback = () => runOrder.push('frame');
      global.requestAnimationFrame(callback);

      // Advancing timers less than a frame (which is 16ms)
      timers.advanceTimersByTime(6);
      expect(global.Date.now()).toEqual(start + 6);

      // frame not yet executed
      expect(runOrder).toEqual([]);

      // move timers forward to execute frame
      timers.advanceTimersToNextFrame();

      // frame has executed as time has moved forward 10ms to get to the 16ms frame time
      expect(runOrder).toEqual(['frame']);
      expect(global.Date.now()).toEqual(start + 16);
    });

    it('should execute any timers on the way to the animation frame', () => {
      const global = {
        Date,
        cancelAnimationFrame: () => {},
        clearInterval,
        clearTimeout,
        process,
        requestAnimationFrame: () => -1,
        setInterval,
        setTimeout,
      } as unknown as typeof globalThis;

      const timers = new FakeTimers({config: makeProjectConfig(), global});
      timers.useFakeTimers();

      const runOrder: Array<string> = [];

      global.requestAnimationFrame(() => runOrder.push('frame'));

      // scheduling a timeout that will be executed on the way to the frame
      global.setTimeout(() => runOrder.push('timeout'), 10);

      // move timers forward to execute frame
      timers.advanceTimersToNextFrame();

      expect(runOrder).toEqual(['timeout', 'frame']);
    });

    it('should not execute any timers scheduled inside of an animation frame callback', () => {
      const global = {
        Date,
        cancelAnimationFrame: () => {},
        clearInterval,
        clearTimeout,
        process,
        requestAnimationFrame: () => -1,
        setInterval,
        setTimeout,
      } as unknown as typeof globalThis;

      const timers = new FakeTimers({config: makeProjectConfig(), global});
      timers.useFakeTimers();

      const runOrder: Array<string> = [];

      global.requestAnimationFrame(() => {
        runOrder.push('frame');
        // scheduling a timer inside of a frame
        global.setTimeout(() => runOrder.push('timeout'), 1);
      });

      timers.advanceTimersToNextFrame();

      // timeout not yet executed
      expect(runOrder).toEqual(['frame']);

      // validating that the timer will still be executed
      timers.advanceTimersByTime(1);
      expect(runOrder).toEqual(['frame', 'timeout']);
    });

    it('should call animation frame callbacks with the latest system time', () => {
      const global = {
        Date,
        clearInterval,
        clearTimeout,
        performance,
        process,
        requestAnimationFrame: () => -1,
        setInterval,
        setTimeout,
      } as unknown as typeof globalThis;

      const timers = new FakeTimers({config: makeProjectConfig(), global});
      timers.useFakeTimers();

      const callback = jest.fn();

      global.requestAnimationFrame(callback);

      timers.advanceTimersToNextFrame();

      // `requestAnimationFrame` callbacks are called with a `DOMHighResTimeStamp`
      expect(callback).toHaveBeenCalledWith(global.performance.now());
    });
  });

  describe('reset', () => {
    it('resets all pending setTimeouts', () => {
      const global = {
        Date,
        clearInterval,
        clearTimeout,
        process,
        setInterval,
        setTimeout,
      } as unknown as typeof globalThis;
      const timers = new FakeTimers({config: makeProjectConfig(), global});
      timers.useFakeTimers();

      const mock1 = jest.fn();
      global.setTimeout(mock1, 100);

      timers.reset();
      timers.runAllTimers();
      expect(mock1).toHaveBeenCalledTimes(0);
    });

    it('resets all pending setIntervals', () => {
      const global = {
        Date,
        clearInterval,
        clearTimeout,
        process,
        setInterval,
        setTimeout,
      } as unknown as typeof globalThis;
      const timers = new FakeTimers({config: makeProjectConfig(), global});
      timers.useFakeTimers();

      const mock1 = jest.fn();
      global.setInterval(mock1, 200);

      timers.reset();
      timers.runAllTimers();
      expect(mock1).toHaveBeenCalledTimes(0);
    });

    it('resets all pending ticks callbacks', () => {
      const global = {
        Date,
        clearInterval,
        clearTimeout,
        process: {nextTick: () => {}},
        setImmediate: () => {},
        setInterval,
        setTimeout,
      } as unknown as typeof globalThis;
      const timers = new FakeTimers({config: makeProjectConfig(), global});
      timers.useFakeTimers({toFake: ['nextTick', 'setImmediate']});

      const mock1 = jest.fn();
      global.process.nextTick(mock1);
      global.setImmediate(mock1);

      timers.reset();
      timers.runAllTicks();
      expect(mock1).toHaveBeenCalledTimes(0);
    });

    it('resets current advanceTimersByTime time cursor', () => {
      const global = {
        Date,
        clearInterval,
        clearTimeout,
        process,
        setInterval,
        setTimeout,
      } as unknown as typeof globalThis;
      const timers = new FakeTimers({config: makeProjectConfig(), global});
      timers.useFakeTimers();

      const mock1 = jest.fn();
      global.setTimeout(mock1, 100);
      timers.advanceTimersByTime(50);

      timers.reset();
      global.setTimeout(mock1, 100);

      timers.advanceTimersByTime(50);
      expect(mock1).toHaveBeenCalledTimes(0);
    });

    it('resets all scheduled animation frames', () => {
      const global = {
        Date,
        clearInterval,
        clearTimeout,
        process,
        requestAnimationFrame: () => -1,
        setInterval,
        setTimeout,
      } as unknown as typeof globalThis;
      const timers = new FakeTimers({config: makeProjectConfig(), global});
      timers.useFakeTimers();

      const mock1 = jest.fn();
      global.requestAnimationFrame(mock1);

      timers.reset();
      timers.runAllTimers();
      expect(mock1).toHaveBeenCalledTimes(0);
    });
  });

  describe('runOnlyPendingTimers', () => {
    it('runs all timers in order', () => {
      const nativeSetImmediate = jest.fn();

      const global = {
        Date,
        clearInterval,
        clearTimeout,
        process,
        setImmediate: nativeSetImmediate,
        setInterval,
        setTimeout,
      } as unknown as typeof globalThis;

      const timers = new FakeTimers({config: makeProjectConfig(), global});
      timers.useFakeTimers();

      const runOrder: Array<string> = [];

      global.setTimeout(function cb() {
        runOrder.push('mock1');
        global.setTimeout(cb, 100);
      }, 100);

      global.setTimeout(function cb() {
        runOrder.push('mock2');
        global.setTimeout(cb, 50);
      }, 0);

      global.setInterval(() => {
        runOrder.push('mock3');
      }, 200);

      global.setImmediate(() => {
        runOrder.push('mock4');
      });

      global.setImmediate(function cb() {
        runOrder.push('mock5');
        global.setTimeout(cb, 400);
      });

      timers.runOnlyPendingTimers();
      const firsRunOrder = [
        'mock4',
        'mock5',
        'mock2',
        'mock2',
        'mock1',
        'mock2',
        'mock2',
        'mock3',
        'mock1',
        'mock2',
      ];

      expect(runOrder).toEqual(firsRunOrder);

      timers.runOnlyPendingTimers();
      expect(runOrder).toEqual([
        ...firsRunOrder,
        'mock2',
        'mock1',
        'mock2',
        'mock2',
        'mock5',
        'mock3',
        'mock1',
        'mock2',
      ]);
    });

    it('does not run timers that were cleared in another timer', () => {
      const global = {
        Date,
        clearInterval,
        clearTimeout,
        process,
        setInterval,
        setTimeout,
      } as unknown as typeof globalThis;
      const timers = new FakeTimers({config: makeProjectConfig(), global});
      timers.useFakeTimers();

      const fn = jest.fn();
      const timer = global.setTimeout(fn, 10);
      global.setTimeout(() => {
        global.clearTimeout(timer);
      }, 0);

      timers.runOnlyPendingTimers();
      expect(fn).not.toHaveBeenCalled();
    });
  });

  describe('useRealTimers', () => {
    it('resets native timer APIs', () => {
      const nativeSetTimeout = jest.fn();
      const nativeSetInterval = jest.fn();
      const nativeClearTimeout = jest.fn();
      const nativeClearInterval = jest.fn();

      const global = {
        Date,
        clearInterval: nativeClearInterval,
        clearTimeout: nativeClearTimeout,
        process,
        setInterval: nativeSetInterval,
        setTimeout: nativeSetTimeout,
      } as unknown as typeof globalThis;
      const timers = new FakeTimers({config: makeProjectConfig(), global});
      timers.useFakeTimers();

      // Ensure that timers has overridden the native timer APIs
      // (because if it didn't, this test might pass when it shouldn't)
      expect(global.setTimeout).not.toBe(nativeSetTimeout);
      expect(global.setInterval).not.toBe(nativeSetInterval);
      expect(global.clearTimeout).not.toBe(nativeClearTimeout);
      expect(global.clearInterval).not.toBe(nativeClearInterval);

      timers.useRealTimers();

      expect(global.setTimeout).toBe(nativeSetTimeout);
      expect(global.setInterval).toBe(nativeSetInterval);
      expect(global.clearTimeout).toBe(nativeClearTimeout);
      expect(global.clearInterval).toBe(nativeClearInterval);
    });

    it('resets native process.nextTick when present', () => {
      const nativeProcessNextTick = jest.fn();

      const global = {
        Date,
        clearInterval,
        clearTimeout,
        process: {nextTick: nativeProcessNextTick},
        setInterval,
        setTimeout,
      } as unknown as typeof globalThis;
      const timers = new FakeTimers({config: makeProjectConfig(), global});
      timers.useFakeTimers({toFake: ['nextTick']});

      // Ensure that timers has overridden the native timer APIs
      // (because if it didn't, this test might pass when it shouldn't)
      expect(global.process.nextTick).not.toBe(nativeProcessNextTick);

      timers.useRealTimers();

      expect(global.process.nextTick).toBe(nativeProcessNextTick);
    });

    it('resets native setImmediate when present', () => {
      const nativeSetImmediate = jest.fn();
      const nativeClearImmediate = jest.fn();

      const global = {
        Date,
        clearImmediate: nativeClearImmediate,
        clearInterval,
        clearTimeout,
        process,
        setImmediate: nativeSetImmediate,
        setInterval,
        setTimeout,
      } as unknown as typeof globalThis;
      const timers = new FakeTimers({config: makeProjectConfig(), global});
      timers.useFakeTimers();

      // Ensure that timers has overridden the native timer APIs
      // (because if it didn't, this test might pass when it shouldn't)
      expect(global.setImmediate).not.toBe(nativeSetImmediate);
      expect(global.clearImmediate).not.toBe(nativeClearImmediate);

      timers.useRealTimers();

      expect(global.setImmediate).toBe(nativeSetImmediate);
      expect(global.clearImmediate).toBe(nativeClearImmediate);
    });
  });

  describe('useFakeTimers', () => {
    it('resets mock timer APIs', () => {
      const nativeSetTimeout = jest.fn();
      const nativeSetInterval = jest.fn();
      const nativeClearTimeout = jest.fn();
      const nativeClearInterval = jest.fn();

      const global = {
        Date,
        clearInterval: nativeClearInterval,
        clearTimeout: nativeClearTimeout,
        process,
        setInterval: nativeSetInterval,
        setTimeout: nativeSetTimeout,
      } as unknown as typeof globalThis;
      const timers = new FakeTimers({config: makeProjectConfig(), global});
      timers.useRealTimers();

      // Ensure that the real timers are installed at this point
      // (because if they aren't, this test might pass when it shouldn't)
      expect(global.setTimeout).toBe(nativeSetTimeout);
      expect(global.setInterval).toBe(nativeSetInterval);
      expect(global.clearTimeout).toBe(nativeClearTimeout);
      expect(global.clearInterval).toBe(nativeClearInterval);

      timers.useFakeTimers();

      expect(global.setTimeout).not.toBe(nativeSetTimeout);
      expect(global.setInterval).not.toBe(nativeSetInterval);
      expect(global.clearTimeout).not.toBe(nativeClearTimeout);
      expect(global.clearInterval).not.toBe(nativeClearInterval);
    });

    it('resets mock process.nextTick when present', () => {
      const nativeProcessNextTick = jest.fn();

      const global = {
        Date,
        clearInterval,
        clearTimeout,
        process: {nextTick: nativeProcessNextTick},
        setInterval,
        setTimeout,
      } as unknown as typeof globalThis;
      const timers = new FakeTimers({config: makeProjectConfig(), global});
      timers.useRealTimers();

      // Ensure that the real timers are installed at this point
      // (because if they aren't, this test might pass when it shouldn't)
      expect(global.process.nextTick).toBe(nativeProcessNextTick);

      timers.useFakeTimers({toFake: ['nextTick']});

      expect(global.process.nextTick).not.toBe(nativeProcessNextTick);
    });

    it('resets mock setImmediate when present', () => {
      const nativeSetImmediate = jest.fn();
      const nativeClearImmediate = jest.fn();

      const global = {
        Date,
        clearImmediate: nativeClearImmediate,
        clearInterval,
        clearTimeout,
        process,
        setImmediate: nativeSetImmediate,
        setInterval,
        setTimeout,
      } as unknown as typeof globalThis;
      const fakeTimers = new FakeTimers({config: makeProjectConfig(), global});
      fakeTimers.useRealTimers();

      // Ensure that the real timers are installed at this point
      // (because if they aren't, this test might pass when it shouldn't)
      expect(global.setImmediate).toBe(nativeSetImmediate);
      expect(global.clearImmediate).toBe(nativeClearImmediate);

      fakeTimers.useFakeTimers();

      expect(global.setImmediate).not.toBe(nativeSetImmediate);
      expect(global.clearImmediate).not.toBe(nativeClearImmediate);
    });
  });

  describe('getTimerCount', () => {
    let timers: FakeTimers;
    let fakedGlobal: typeof globalThis;
    beforeEach(() => {
      fakedGlobal = {
        Date,
        clearInterval,
        clearTimeout,
        process,
        setImmediate,
        setInterval,
        setTimeout,
      } as unknown as typeof globalThis;
      timers = new FakeTimers({
        config: makeProjectConfig(),
        global: fakedGlobal,
      });

      timers.useFakeTimers({
        toFake: ['nextTick', 'setImmediate', 'setInterval', 'setTimeout'],
      });
    });

    afterEach(() => {
      timers.useRealTimers();
    });

    it('returns the correct count', () => {
      fakedGlobal.setTimeout(() => {}, 0);
      fakedGlobal.setTimeout(() => {}, 0);
      fakedGlobal.setTimeout(() => {}, 10);

      expect(timers.getTimerCount()).toBe(3);

      timers.advanceTimersByTime(5);

      expect(timers.getTimerCount()).toBe(1);

      timers.advanceTimersByTime(5);

      expect(timers.getTimerCount()).toBe(0);
    });

    it('includes immediates and ticks', () => {
      fakedGlobal.setTimeout(() => {}, 0);
      fakedGlobal.setImmediate(() => {});
      process.nextTick(() => {});

      expect(timers.getTimerCount()).toBe(3);
    });

    it('not includes cancelled immediates', () => {
      fakedGlobal.setImmediate(() => {});
      expect(timers.getTimerCount()).toBe(1);
      timers.clearAllTimers();

      expect(timers.getTimerCount()).toBe(0);
    });
  });

  describe('advanceTimersToNextTimerAsync', () => {
    it('should advance the clock at the moment of the first scheduled timer', async () => {
      const global = {
        Date,
        Promise,
        clearInterval,
        clearTimeout,
        process,
        setInterval,
        setTimeout,
      } as unknown as typeof globalThis;
      const timers = new FakeTimers({config: makeProjectConfig(), global});
      timers.useFakeTimers();
      timers.setSystemTime(0);

      const spy = jest.fn();
      global.setTimeout(async () => {
        await Promise.resolve();
        global.setTimeout(spy, 100);
      }, 100);

      await timers.advanceTimersToNextTimerAsync();
      expect(timers.now()).toBe(100);

      await timers.advanceTimersToNextTimerAsync();
      expect(timers.now()).toBe(200);
      expect(spy).toHaveBeenCalled();
    });

    it('should advance the clock at the moment of the n-th scheduled timer', async () => {
      const global = {
        Date,
        Promise,
        clearInterval,
        clearTimeout,
        process,
        setInterval,
        setTimeout,
      } as unknown as typeof globalThis;
      const timers = new FakeTimers({config: makeProjectConfig(), global});
      timers.useFakeTimers();
      timers.setSystemTime(0);

      const spy = jest.fn();
      global.setTimeout(async () => {
        await Promise.resolve();
        global.setTimeout(spy, 100);
      }, 100);

      await timers.advanceTimersToNextTimerAsync(2);

      expect(timers.now()).toBe(200);
      expect(spy).toHaveBeenCalled();
    });
  });

  describe('runAllTimersAsync', () => {
    it('should advance the clock to the last scheduled timer', async () => {
      const global = {
        Date,
        Promise,
        clearInterval,
        clearTimeout,
        process,
        setInterval,
        setTimeout,
      } as unknown as typeof globalThis;
      const timers = new FakeTimers({config: makeProjectConfig(), global});
      timers.useFakeTimers();
      timers.setSystemTime(0);

      const spy = jest.fn();
      const spy2 = jest.fn();
      global.setTimeout(async () => {
        await Promise.resolve();
        global.setTimeout(spy, 100);
        global.setTimeout(spy2, 200);
      }, 100);

      await timers.runAllTimersAsync();
      expect(timers.now()).toBe(300);
      expect(spy).toHaveBeenCalled();
      expect(spy2).toHaveBeenCalled();
    });
  });

  describe('runOnlyPendingTimersAsync', () => {
    it('should advance the clock to the last scheduled timer', async () => {
      const global = {
        Date,
        Promise,
        clearInterval,
        clearTimeout,
        process,
        setInterval,
        setTimeout,
      } as unknown as typeof globalThis;
      const timers = new FakeTimers({config: makeProjectConfig(), global});
      timers.useFakeTimers();
      timers.setSystemTime(0);

      const spy = jest.fn();
      const spy2 = jest.fn();
      global.setTimeout(spy, 50);
      global.setTimeout(spy2, 50);
      global.setTimeout(async () => {
        await Promise.resolve();
      }, 100);

      await timers.runOnlyPendingTimersAsync();
      expect(timers.now()).toBe(100);
      expect(spy).toHaveBeenCalled();
      expect(spy2).toHaveBeenCalled();
    });
  });

  describe('advanceTimersByTimeAsync', () => {
    it('should advance the clock', async () => {
      const global = {
        Date,
        Promise,
        clearInterval,
        clearTimeout,
        process,
        setInterval,
        setTimeout,
      } as unknown as typeof globalThis;
      const timers = new FakeTimers({config: makeProjectConfig(), global});
      timers.useFakeTimers();

      const spy = jest.fn();
      global.setTimeout(async () => {
        await Promise.resolve();
        global.setTimeout(spy, 100);
      }, 100);

      await timers.advanceTimersByTimeAsync(200);
      expect(spy).toHaveBeenCalled();
    });
  });

  describe('setTimerTickMode', () => {
    let global: typeof globalThis;
    let timers: FakeTimers;
    const realSetTimeout = setTimeout;
    beforeEach(() => {
      global = {
        Date,
        Promise,
        clearInterval,
        clearTimeout,
        process,
        setInterval,
        setTimeout,
      } as unknown as typeof globalThis;
      timers = new FakeTimers({config: makeProjectConfig(), global});
      timers.useFakeTimers();
    });

    afterEach(() => {
      timers.useRealTimers();
    });

    it('should advance the clock to next timer with nextAsync', async () => {
      timers.setTimerTickMode({mode: 'nextAsync'});
      await new Promise(resolve => global.setTimeout(resolve, 5000));
      await new Promise(resolve => global.setTimeout(resolve, 5000));
      await new Promise(resolve => global.setTimeout(resolve, 5000));
      await new Promise(resolve => global.setTimeout(resolve, 5000));
      // test should not time out
    });

    it('should advance the clock in real time with delta', async () => {
      timers.setTimerTickMode({delta: 10, mode: 'interval'});
      const spy = jest.fn();
      global.setTimeout(spy, 10);
      await new Promise(resolve => realSetTimeout(resolve, 5));
      expect(spy).not.toHaveBeenCalled();
      await new Promise(resolve => realSetTimeout(resolve, 5));
      expect(spy).toHaveBeenCalled();
    });
  });

  describe('now', () => {
    let timers: FakeTimers;
    let fakedGlobal: typeof globalThis;

    beforeEach(() => {
      fakedGlobal = {
        Date,
        clearInterval,
        clearTimeout,
        process,
        setInterval,
        setTimeout,
      } as unknown as typeof globalThis;
      timers = new FakeTimers({
        config: makeProjectConfig(),
        global: fakedGlobal,
      });
    });

    it('returns the current clock', () => {
      timers.useFakeTimers();
      timers.setSystemTime(0);
      fakedGlobal.setTimeout(() => {}, 2);
      fakedGlobal.setTimeout(() => {}, 100);

      expect(timers.now()).toBe(0);

      // This should run the 2ms timer, and then advance _now by 3ms
      timers.advanceTimersByTime(5);
      expect(timers.now()).toBe(5);

      // Advance _now even though there are no timers to run
      timers.advanceTimersByTime(5);
      expect(timers.now()).toBe(10);

      // Run up to the 100ms timer
      timers.runAllTimers();
      expect(timers.now()).toBe(100);

      // Verify that runOnlyPendingTimers advances now only up to the first
      // recursive timer
      fakedGlobal.setTimeout(function infinitelyRecursingCallback() {
        fakedGlobal.setTimeout(infinitelyRecursingCallback, 20);
      }, 10);
      timers.runOnlyPendingTimers();
      expect(timers.now()).toBe(110);

      // For modern timers, reset() explicitly preserves the clock time
      timers.reset();
      expect(timers.now()).toBe(110);
    });

    it('returns the real time if useFakeTimers is not called', () => {
      const before = Date.now();
      const now = timers.now();
      const after = Date.now();
      expect(now).toBeGreaterThanOrEqual(before);
      expect(now).toBeLessThanOrEqual(after);
    });
  });

  describe('Temporal', () => {
    const epoch_ms = new Date('2026-01-01T00:00:00Z').getTime();
    let timers: FakeTimers;
    let fakedGlobal: typeof globalThis;

    beforeEach(() => {
      fakedGlobal = {
        Date,
        clearInterval,
        clearTimeout,
        process,
        setInterval,
        setTimeout,
      } as unknown as typeof globalThis;
      timers = new FakeTimers({
        config: makeProjectConfig(),
        global: fakedGlobal,
      });
    });

    afterEach(() => {
      timers.useRealTimers();
    });

    it('setSystemTime accepts an object with epochMilliseconds', () => {
      timers.useFakeTimers();
      timers.setSystemTime({epochMilliseconds: epoch_ms});
      expect(fakedGlobal.Date.now()).toBe(epoch_ms);
    });

    it('useFakeTimers({now}) accepts an object with epochMilliseconds', () => {
      timers.useFakeTimers({now: {epochMilliseconds: epoch_ms}});
      expect(fakedGlobal.Date.now()).toBe(epoch_ms);
    });

    it('advanceTimersByTime accepts an object with total()', () => {
      timers.useFakeTimers({now: 0});
      timers.advanceTimersByTime({
        total: ({unit}) => (unit === 'millisecond' ? 5000 : 5),
      } as TemporalDuration);
      expect(fakedGlobal.Date.now()).toBe(5000);
    });

    it('advanceTimersByTimeAsync accepts an object with total()', async () => {
      const asyncGlobal = {
        Date,
        Promise,
        clearInterval,
        clearTimeout,
        process,
        setInterval,
        setTimeout,
      } as unknown as typeof globalThis;
      const asyncTimers = new FakeTimers({
        config: makeProjectConfig(),
        global: asyncGlobal,
      });
      asyncTimers.useFakeTimers({now: 0});
      await asyncTimers.advanceTimersByTimeAsync({
        total: ({unit}) => (unit === 'millisecond' ? 5000 : 5),
      } as TemporalDuration);
      expect(asyncGlobal.Date.now()).toBe(5000);
      asyncTimers.useRealTimers();
    });
  });
});

describe('doNotFake', () => {
  it('rejects a name that does not exist', () => {
    const timers = new FakeTimers({
      config: makeProjectConfig(),
      global: globalThis,
    });

    expect(() =>
      timers.useFakeTimers({
        doNotFake: ['Date', 'setTimout' as 'setTimeout'],
      }),
    ).toThrow(
      'has an unknown name "setTimout". The names are Date, Intl, Temporal,',
    );
  });

  it('rejects `undefined`', () => {
    const timers = new FakeTimers({
      config: makeProjectConfig(),
      global: globalThis,
    });

    expect(() =>
      timers.useFakeTimers({doNotFake: [undefined as unknown as 'Date']}),
    ).toThrow('has an unknown name "undefined"');
  });

  it('keeps the current clock when it rejects a name', () => {
    const timers = new FakeTimers({
      config: makeProjectConfig(),
      global: globalThis,
    });
    timers.useFakeTimers({now: 1});
    const fakeSetTimeout = globalThis.setTimeout;

    expect(() =>
      timers.useFakeTimers({doNotFake: ['foo' as 'setTimeout']}),
    ).toThrow('has an unknown name "foo"');
    expect(globalThis.setTimeout).toBe(fakeSetTimeout);
    expect(Date.now()).toBe(1);

    timers.useRealTimers();
    expect(globalThis.setTimeout).not.toBe(fakeSetTimeout);
  });

  it('accepts an API that the environment does not have', () => {
    const timers = new FakeTimers({
      config: makeProjectConfig(),
      global: globalThis,
    });

    timers.useFakeTimers({doNotFake: ['requestAnimationFrame']});
    timers.useRealTimers();
  });
});

describe('toFake', () => {
  const {Date: realDate, setTimeout: realSetTimeout} = globalThis;
  let timers: FakeTimers;

  const createTimers = (fakeTimers?: Config.FakeTimersConfig) => {
    timers = new FakeTimers({
      config: makeProjectConfig(
        fakeTimers && {
          fakeTimers: fakeTimers as Config.ProjectConfig['fakeTimers'],
        },
      ),
      global: globalThis,
    });
    return timers;
  };

  afterEach(() => {
    timers.useRealTimers();
  });

  it('fakes only the listed APIs', () => {
    createTimers().useFakeTimers({now: 1, toFake: ['Date']});

    expect(Date.now()).toBe(1);
    expect(globalThis.setTimeout).toBe(realSetTimeout);
  });

  it('formats the fake time when `Date` is listed', () => {
    createTimers().useFakeTimers({now: 0, toFake: ['Date']});

    const format = new Intl.DateTimeFormat('en', {
      timeZone: 'UTC',
      year: 'numeric',
    });

    expect(format.format()).toBe('1970');
  });

  it('formats the real time when `Date` is not faked', () => {
    const realYear = String(new Date().getUTCFullYear());
    createTimers().useFakeTimers({doNotFake: ['Date'], now: 0});

    const format = new Intl.DateTimeFormat('en', {
      timeZone: 'UTC',
      year: 'numeric',
    });

    expect(format.format()).toBe(realYear);
  });

  it.each([
    [{doNotFake: ['Intl' as const]}, {Date: true, Intl: false}],
    [{toFake: ['Intl' as const]}, {Date: false, Intl: true}],
  ])('fakes `Intl` on its own with %j', (options, faked) => {
    const realIntl = globalThis.Intl;
    createTimers().useFakeTimers(options);

    expect({
      Date: globalThis.Date !== realDate,
      Intl: globalThis.Intl !== realIntl,
    }).toEqual(faked);
  });

  it.each([
    ['the list is empty', []],
    ['the environment has none of the APIs', ['requestIdleCallback' as const]],
  ])('fakes nothing when %s', (_, toFake) => {
    createTimers().useFakeTimers({toFake});

    expect(globalThis.Date).toBe(realDate);
    expect(globalThis.setTimeout).toBe(realSetTimeout);
  });

  it('is read from the project config', () => {
    createTimers({toFake: ['Date']}).useFakeTimers();

    expect(globalThis.Date).not.toBe(realDate);
    expect(globalThis.setTimeout).toBe(realSetTimeout);
  });

  it('replaces `doNotFake` from the project config', () => {
    createTimers({doNotFake: ['Date']}).useFakeTimers({toFake: ['Date']});

    expect(globalThis.Date).not.toBe(realDate);
    expect(globalThis.setTimeout).toBe(realSetTimeout);
  });

  it('is replaced by `doNotFake` from the call', () => {
    createTimers({toFake: ['Date']}).useFakeTimers({doNotFake: ['Date']});

    expect(globalThis.Date).toBe(realDate);
    expect(globalThis.setTimeout).not.toBe(realSetTimeout);
  });

  it('cannot be used together with `doNotFake`', () => {
    expect(() =>
      createTimers().useFakeTimers({
        doNotFake: ['Date'],
        toFake: ['setTimeout'],
      }),
    ).toThrow(
      'The `doNotFake` and `toFake` options of fake timers cannot be used together.',
    );
  });

  it('rejects a name that does not exist', () => {
    expect(() =>
      createTimers().useFakeTimers({toFake: ['setTimout' as 'setTimeout']}),
    ).toThrow(
      'The `toFake` option of fake timers has an unknown name "setTimout"',
    );
  });

  it.each(['doNotFake', 'toFake'])(
    'keeps the current clock when `%s` is not an array',
    option => {
      createTimers().useFakeTimers({now: 42});

      expect(() => timers.useFakeTimers({[option]: null})).toThrow(
        `The \`${option}\` option of fake timers must be an array of names.`,
      );
      expect(Date.now()).toBe(42);
    },
  );
});

describe('microtasks', () => {
  const {queueMicrotask: realQueueMicrotask} = globalThis;
  const {nextTick: realNextTick} = process;
  let timers: FakeTimers;

  beforeEach(() => {
    timers = new FakeTimers({
      config: makeProjectConfig(),
      global: globalThis,
    });
  });

  afterEach(() => {
    timers.useRealTimers();
  });

  it.each([
    ['by default', undefined],
    ['when `doNotFake` lists other APIs', {doNotFake: ['Date' as const]}],
    ['when `doNotFake` is empty', {doNotFake: []}],
  ])('are real %s', async (_, options) => {
    timers.useFakeTimers(options);

    expect(process.nextTick).toBe(realNextTick);
    expect(globalThis.queueMicrotask).toBe(realQueueMicrotask);

    await new Promise<void>(resolve => {
      process.nextTick(() => {
        queueMicrotask(resolve);
      });
    });
  });

  it('are fake when `toFake` lists them', () => {
    timers.useFakeTimers({toFake: ['nextTick', 'queueMicrotask']});
    const callback = jest.fn();

    process.nextTick(callback);
    queueMicrotask(callback);
    expect(callback).not.toHaveBeenCalled();

    timers.runAllTicks();
    expect(callback).toHaveBeenCalledTimes(2);
  });
});
