/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

test.failing('failing', function* () {
  throw new Error('expected');
});

test.failing.each([1])('failing each', function* () {
  throw new Error('expected');
});

test.concurrent.failing('concurrent failing', function* () {
  throw new Error('expected');
});

test.failing('with a callback', function* (done) {
  done(new Error('expected'));
});

test.failing('async generator', async function* () {
  throw new Error('expected');
});
