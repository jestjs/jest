/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

'use strict';

const realSetImmediate = setImmediate;
const realSetTimeout = setTimeout;
const first = Promise.withResolvers();

test.concurrent('turns on fake timers', async () => {
  jest.useFakeTimers();
  first.resolve();
});

test.concurrent('still has them after the other test ends', async () => {
  await first.promise;
  await new Promise(resolve => realSetImmediate(resolve));
  expect(setTimeout).not.toBe(realSetTimeout);
});
