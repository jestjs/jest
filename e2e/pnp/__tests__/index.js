/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 */

const lib = require('foo');

it('should work', () => {
  expect(process.versions.pnp).toBeTruthy();
  expect(lib()).toBe(42);
});

it('loads the peer-dependent workspace through another workspace', () => {
  const consumer = require('consumer');
  expect(consumer()).not.toBe(require.resolve('../packages/peer-dependent'));
});
