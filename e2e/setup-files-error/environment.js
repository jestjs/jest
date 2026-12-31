/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

'use strict';

const {TestEnvironment} = require('jest-environment-node');

module.exports = class extends TestEnvironment {
  constructor(config, context) {
    super(config, context);
    // Jest can't exit until the environment is torn down.
    this.timer = setInterval(() => {}, 1000);
  }

  async teardown() {
    clearInterval(this.timer);
    await super.teardown();
    console.error('environment torn down');
    if (process.env.TEARDOWN_ERROR) {
      throw new Error('teardown failed');
    }
  }
};
