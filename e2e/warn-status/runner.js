/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

const lint = require('./lint');

module.exports = class LintRunner {
  async runTests(tests, watcher, onStart, onResult) {
    for (const test of tests) {
      await onStart(test);
      await onResult(test, lint(test.path));
    }
  }
};
