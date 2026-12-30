/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

beforeAll(() => {
  expect(1).toBe(1);
});

test('without assertions', () => {
  expect.hasAssertions();
});
