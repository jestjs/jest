/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

const callFail = fail;

test('ends before the call', () => {
  setTimeout(() => callFail('too late'), 200);
});
