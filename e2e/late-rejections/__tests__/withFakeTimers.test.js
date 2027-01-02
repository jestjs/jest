/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

test('does not wait for a promise', () => {
  jest.useFakeTimers();
  Promise.reject(new Error('rejected with fake timers'));
});
