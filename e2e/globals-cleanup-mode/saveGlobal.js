/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

const os = require('node:os');

// Builtin modules are shared by all test files and `globalTeardown`.
module.exports = function saveGlobal(name) {
  globalThis.probe = {foo: 1};
  os.savedGlobals = {...os.savedGlobals, [name]: globalThis.probe};
};
