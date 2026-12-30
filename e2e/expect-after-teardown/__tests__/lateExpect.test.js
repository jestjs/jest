/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
'use strict';

test('does not await an assertion', () => {
  const promise = new Promise(resolve => setTimeout(resolve, 500, 1));
  // eslint-disable-next-line jest/valid-expect
  expect(promise).resolves.toBe(1);
});
