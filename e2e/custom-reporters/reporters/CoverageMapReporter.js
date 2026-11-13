/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

'use strict';

const path = require('node:path');

class CoverageMapReporter {
  onRunComplete(testContexts, results) {
    const files = results.coverageMap
      ? results.coverageMap.files().map(file => path.basename(file))
      : [];

    console.log(`coverageMap files: ${files.sort().join(', ')}`);
  }
}

module.exports = CoverageMapReporter;
