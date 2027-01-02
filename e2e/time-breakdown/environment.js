/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

const {TestEnvironment} = require('jest-environment-node');
const wait = require('./wait');

module.exports = class extends TestEnvironment {
  async setup() {
    await super.setup();
    // Longer than loading the environment takes.
    wait(500);
  }
};
