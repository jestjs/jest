/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

const path = require('node:path');

module.exports = class {
  onTestFileResult(test, testResult) {
    const testFile = path.basename(test.path);
    console.log(JSON.stringify({coverage: testResult.coverage, testFile}));

    // This must not change the coverage of the next test files
    for (const file of Object.values(testResult.coverage)) {
      file.fnMap[0].name = 'changed';
    }
  }
};
