/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

const {TestEnvironment} = require('jest-environment-node');
const {uncovered} = require('./module');

module.exports = class extends TestEnvironment {
  async setup() {
    await super.setup();
    uncovered();
  }

  handleTestEvent() {
    uncovered();
    require('./loadedLate').uncovered();
  }
};
