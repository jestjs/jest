/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
'use strict';

describe('retry', () => {
  jest.retryTimes(1, {
    entireDescribe: process.env.RETRY_DESCRIBE === 'true',
    logErrorsBeforeRetry: true,
  });

  let attempts = 0;
  test('passes on the second attempt', () => {
    if (++attempts === 1) {
      Promise.reject(new Error('First attempt'));
    }
    expect(attempts).toBe(2);
  });
});
