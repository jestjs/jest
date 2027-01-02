/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

const {TestEnvironment} = require('jest-environment-node');
const advanceClock = require('./clock');

module.exports = class extends TestEnvironment {
  constructor(...args) {
    super(...args);
    advanceClock(100_000);
  }

  async setup() {
    await super.setup();
    advanceClock(1_000_000);
  }

  handleTestEvent({name}) {
    // After the last test and hook.
    if (name === 'teardown') {
      advanceClock(1_000_000);
    }
  }
};
