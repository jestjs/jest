/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

test('uses the project function', () => {
  expect(() => fail('mine')).toThrow('own: mine');
});
