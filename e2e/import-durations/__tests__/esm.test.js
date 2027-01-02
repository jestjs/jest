/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

test('requires ES modules', () => {
  expect(require('../esm/index.mjs').answer).toBe(42);
  expect(require('../esm/index.mjs').answer).toBe(42);
  expect(require('../esm/syntax').answer).toBe(42);
});

test('requires a mocked ES module', () => {
  jest.unstable_mockModule('../esm/mocked.mjs', () => ({answer: 1}));
  expect(require('../esm/mocked.mjs').answer).toBe(1);
  expect(require('../esm/mocked.mjs').answer).toBe(1);
});
