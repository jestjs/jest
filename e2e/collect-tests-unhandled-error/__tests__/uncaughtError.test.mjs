/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

await new Promise(resolve => {
  setTimeout(() => {
    setTimeout(resolve, 10);
    throw new Error('thrown while loading');
  }, 0);
});

test('a test', () => {});
