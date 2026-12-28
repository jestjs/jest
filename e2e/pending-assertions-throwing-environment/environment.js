/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

const {TestEnvironment} = require('jest-environment-node');

module.exports = class extends TestEnvironment {
  handleTestEvent({hook, name}) {
    if (name === 'hook_success' && hook.type === 'beforeAll') {
      throw new Error('environment check failed');
    }
  }
};
