/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

const {describeNumber, halve} = require('./math');

test('describes zero', () => {
  expect(describeNumber(0)).toMatchSnapshot();
});

test('halves zero', () => {
  expect(halve(0)).toBe(0);
});
