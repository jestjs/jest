/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

let observedCode;
try {
  require('./nested-reaches-mid.mjs');
} catch (error) {
  observedCode = error.code;
}

exports.observed = observedCode;
