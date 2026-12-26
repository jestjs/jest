/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

jest.mock('@/image1.png', () => 'one');

test('aliased names share a mock', () => {
  expect(require('@/image2.png')).toBe('one');
});
