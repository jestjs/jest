/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

test('requires ES modules', () => {
  expect(require('./index.mjs').answer).toBe(42);
  expect(require('./index.mjs').answer).toBe(42);
  expect(require('./syntax').answer).toBe(42);
});
