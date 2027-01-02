/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import getTimeoutError from '../getTimeoutError';

test.each([[undefined], [null], [0], [1.5], [5000], [2 ** 31 - 1]])(
  'accepts %p',
  timeout => {
    expect(getTimeoutError(timeout)).toBeUndefined();
  },
);

test.each([
  [-1, '-1'],
  [NaN, 'NaN'],
  [Infinity, 'Infinity'],
  [2 ** 31, '2147483648'],
  ['5s', 'a value of type string'],
  ['5000', 'a value of type string'],
  [{timeout: 5000}, 'a value of type object'],
])('rejects %p', (timeout, value) => {
  expect(getTimeoutError(timeout)).toBe(
    `Invalid timeout, ${value}. It must be a number of milliseconds from 0 to 2147483647.`,
  );
});
