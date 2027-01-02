/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

'use strict';

const {promise: lastTestStarted, resolve: release} = Promise.withResolvers();
const lazyModule = require('../lazyModule');

// One more test than `maxConcurrency`, so the last one starts while others run.
test.concurrent('makes room for the last test', async () => {});

test.concurrent.each([1, 2, 3, 4])('keeps mocks and modules %i', async () => {
  const mock = jest.fn().mockReturnValue('value');
  mock();
  await lastTestStarted;
  expect(mock).toHaveBeenCalledTimes(1);
  expect(mock()).toBe('value');
  expect(require('../lazyModule')).toBe(lazyModule);
});

test.concurrent('last test', async () => {
  release();
});

const sequentialMock = jest.fn().mockReturnValue('value');

test('resets before a sequential test', () => {
  expect(sequentialMock()).toBeUndefined();
  expect(require('../lazyModule')).not.toBe(lazyModule);
});
