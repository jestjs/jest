/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

test('uses the custom resolver for `expect` required by a test file', () => {
  expect(require('expect')).toBe('custom expect');
  expect(jest.requireActual('expect')).toBe('custom expect');
});

test('supports snapshots', () => {
  expect({a: 1}).toMatchInlineSnapshot(`
    {
      "a": 1,
    }
  `);
});
