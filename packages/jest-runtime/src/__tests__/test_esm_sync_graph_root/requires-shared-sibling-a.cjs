/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

globalThis.__requiresSharedSiblingAEvals =
  (globalThis.__requiresSharedSiblingAEvals ?? 0) + 1;

const {siblingToken} = require('./shared-sibling-esm.mjs');

exports.fromA = siblingToken;
