/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

'use strict';

let running = 0;

beforeAll(() => {
  throw new Error('setup failed');
});
afterAll(() => console.log(`running in afterAll: ${running}`));

it.concurrent('slow test', async () => {
  running++;
  await new Promise(resolve => setTimeout(resolve, 300));
  running--;
});
