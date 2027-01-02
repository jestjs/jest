/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

const sign = require('../src/sign');

test('returns the sign', () => {
  expect(sign(-5)).toBe(-1);
});
