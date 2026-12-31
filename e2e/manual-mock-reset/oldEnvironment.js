/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

'use strict';

const {TestEnvironment} = require('jest-environment-node');

module.exports = class OldEnvironment extends TestEnvironment {
  constructor(config, context) {
    super(config, context);
    this.moduleMocker.markMockAsManualMock = undefined;
    this.moduleMocker.withManualMockCreationScope = undefined;
  }
};
