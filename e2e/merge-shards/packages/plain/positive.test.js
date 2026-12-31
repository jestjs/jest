/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

const {describeNumber, double} = require('./math');

test('describes a positive number', () => {
  console.log('from a test\u2028with a line separator');
  expect(describeNumber(1)).toBe('positive');
});

test('doubles a number', () => {
  expect(double(2)).toBe(4);
});
