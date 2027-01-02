/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// Makes the run look long enough for the summary to show the breakdown.
module.exports = class {
  onTestResult(_test, {perfStats}) {
    const time =
      perfStats.createTestEnvironmentEnd - perfStats.createTestEnvironmentStart;
    process.stderr.write(`Created the environment in ${time} ms\n`);
  }

  onRunComplete(_contexts, results) {
    results.startTime -= 10_000;
  }
};
