/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

const Runtime = require('jest-runtime').default;

// Like a runtime that is built on a Jest version without the breakdown.
module.exports = {
  __esModule: true,
  default: class extends Runtime {},
};
module.exports.default.prototype.getTransformTime = undefined;
