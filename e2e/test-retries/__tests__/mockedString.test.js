/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
'use strict';

let attempts = 0;

beforeAll(() => {
  jest.spyOn(globalThis, 'String').mockReturnValue('1');
});

afterAll(() => {
  jest.restoreAllMocks();
});

test('is not retried without `jest.retryTimes()`', () => {
  attempts++;
  expect(attempts).toBe(2);
});
