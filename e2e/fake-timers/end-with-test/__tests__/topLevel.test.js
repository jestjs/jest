/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

'use strict';

const realSetTimeout = setTimeout;

jest.useFakeTimers();

test.each([1, 2])('stay on when turned on outside of a test %i', () => {
  expect(setTimeout).not.toBe(realSetTimeout);
});
