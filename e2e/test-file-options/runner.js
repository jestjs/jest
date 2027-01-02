/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

const path = require('node:path');
const {default: TestRunner} = require('jest-runner');

module.exports = class extends TestRunner {
  runTests(tests, watcher, options) {
    console.error(`serial: ${options.serial}`);
    const testsWithOptions = tests.map(test =>
      path.basename(test.path) === 'filtered.test.js'
        ? {...test, options: {testNamePattern: 'FIRST'}}
        : test,
    );
    return super.runTests(testsWithOptions, watcher, options);
  }
};
