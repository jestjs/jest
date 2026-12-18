/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

const big = Array.from({length: 1_250_000}, (_, i) => i);
const fns = Array.from({length: 2000}, (_, i) => x => x + i);

function sum() {
  return fns.reduce((acc, fn) => fn(acc), 0) + big.length;
}

module.exports = {sum};
