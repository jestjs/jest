/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

'use strict';

const realSetTimeout = setTimeout;

jest.retryTimes(1, {logErrorsBeforeRetry: true, retryImmediately: true});

test('fails with fake timers on', () => {
  expect(setTimeout).toBe(realSetTimeout);
  jest.useFakeTimers();
  throw new Error('failed with fake timers on');
});

test('has real timers after a failed test', async () => {
  await new Promise(resolve => setTimeout(resolve, 1));
  expect(setTimeout).toBe(realSetTimeout);
});
