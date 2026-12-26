/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

jest.retryTimes(2);

let attempts = 0;

test('passes on the third attempt', () => {
  attempts++;
  if (attempts < 3) {
    fail(`attempt ${attempts}`);
  }
});
