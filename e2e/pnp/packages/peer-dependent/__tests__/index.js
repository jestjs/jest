/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 */

const peerDependent = require('..');

it('loads the peer-dependent workspace by its real path', () => {
  expect(peerDependent()).toBe(require.resolve('..'));
});
