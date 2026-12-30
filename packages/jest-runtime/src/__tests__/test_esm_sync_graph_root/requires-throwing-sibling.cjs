/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

let observed;
try {
  require('./throwing-sibling-esm.mjs');
} catch (error) {
  observed = error.message;
}

exports.observed = observed;
