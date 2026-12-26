/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

'use strict';

const Sequencer = require('@jest/test-sequencer').default;

class VirtualMockIsolationSequencer extends Sequencer {
  sort(tests) {
    const copyTests = [...tests];
    return copyTests.sort((testA, testB) =>
      testA.path.localeCompare(testB.path),
    );
  }
}

module.exports = VirtualMockIsolationSequencer;
