/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

'use strict';

const real = {nextTick: process.nextTick, setTimeout: globalThis.setTimeout};

const expectRealTimers = async () => {
  expect(globalThis.setTimeout).toBe(real.setTimeout);
  expect(process.nextTick).toBe(real.nextTick);
  await new Promise(resolve => setTimeout(resolve, 1));
};

test('spies on fake timers', async () => {
  jest.useFakeTimers({toFake: ['nextTick', 'setTimeout']});
  const setTimeoutSpy = jest.spyOn(globalThis, 'setTimeout');
  jest.spyOn(process, 'nextTick');
  setTimeout(() => {}, 1000);

  jest.useRealTimers();

  expect(setTimeoutSpy).toHaveBeenCalledTimes(1);
  await expectRealTimers();
});

test('has real timers after the spies are restored', expectRealTimers);

test('spies on fake timers that are installed again', async () => {
  jest.useFakeTimers();
  jest.spyOn(globalThis, 'setTimeout');
  jest.useFakeTimers();
  jest.useRealTimers();

  jest.restoreAllMocks();
  await expectRealTimers();
});

test('keeps the spies as they are', () => {
  const object = {method: () => 'real'};
  const otherSpy = jest.spyOn(object, 'method').mockReturnValue('mock');
  jest.useFakeTimers();
  const spy = jest
    .spyOn(globalThis, 'setTimeout')
    .mockName('timer')
    .mockReturnValueOnce('once');
  globalThis.setInterval = otherSpy;

  jest.useRealTimers();

  expect(spy.getMockName()).toBe('timer');
  expect(spy()).toBe('once');
  expect(object.method()).toBe('mock');
});
