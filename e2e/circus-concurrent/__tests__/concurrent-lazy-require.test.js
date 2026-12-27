/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

'use strict';

const {setTimeout: sleep} = require('timers/promises');

test.concurrent('fast', async () => {
  expect(1).toBe(1);
});

test.concurrent('slow: lazy require()', async () => {
  await sleep(50);
  const mod = require('../lazyModule');
  expect(mod.value).toBe('loaded');
});

test.concurrent('slow: jest.now()', async () => {
  await sleep(50);
  expect(typeof jest.now()).toBe('number');
});
