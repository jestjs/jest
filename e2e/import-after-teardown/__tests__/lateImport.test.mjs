/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
import afterTest from '../../afterTest.js';
test('import after done', () => {
  afterTest(async () => {
    const {double} = await import('../double.mjs');
    expect(double(5)).toBe(10);
  });
});
