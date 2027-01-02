/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// Loading a test framework can be slow.
require('./clock')(10_000_000);

module.exports = require('jest-circus/runner');
