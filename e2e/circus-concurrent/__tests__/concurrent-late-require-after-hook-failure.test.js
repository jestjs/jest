/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

'use strict';

describe('failing beforeEach does not leak test scope', () => {
  beforeEach(() => {
    throw new Error('hook boom');
  });

  test('skipped body', () => {});
});

test.concurrent('fast', async () => {
  expect(1).toBe(1);
});

test.concurrent('schedules late require', async () => {
  setTimeout(() => {
    require('../lazyModule');
  }, 0);
});
