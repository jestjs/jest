/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {setTimeout as sleep} from 'node:timers/promises';

test.concurrent('fast', async () => {
  expect(1).toBe(1);
});

test.concurrent('slow: dynamic import()', async () => {
  await sleep(50);
  const mod = await import('../lazyModule.mjs');
  expect(mod.value).toBe('loaded');
});
