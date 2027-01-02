/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
'use strict';

let isReady = false;

jest.retryTimes(1, {logErrorsBeforeRetry: true, retryImmediately: true});

beforeAll(() => {
  jest.spyOn(globalThis, 'Boolean').mockReturnValue(false);
});

afterAll(() => {
  jest.restoreAllMocks();
});

test('is retried before the next test', () => {
  expect(isReady).toBe(true);
});

test('next test', () => {
  isReady = true;
});
