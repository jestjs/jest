/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

const rejectLater = async () => {
  await Promise.resolve();
  throw new Error('rejected in a test');
};

test('does not wait for a promise and throws', () => {
  rejectLater();
  throw new Error('thrown in a test');
});
