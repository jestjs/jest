/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

'use strict';

const fs = require('node:fs');

/**
 * RetryReporter
 * Reporter for testing output of onRunComplete
 */
class RetryReporter {
  constructor(globalConfig, options) {
    this._options = options;
    this._testCaseResults = [];
  }

  onTestCaseResult(test, testCaseResult) {
    this._testCaseResults.push({
      fullName: testCaseResult.fullName,
      invocations: testCaseResult.invocations,
      status: testCaseResult.status,
      title: testCaseResult.title,
      willRetry: testCaseResult.willRetry,
    });
  }

  onRunComplete(contexts, results) {
    if (this._options.output) {
      fs.writeFileSync(this._options.output, JSON.stringify(results, null, 2), {
        encoding: 'utf8',
      });
    }
    if (this._options.testCaseResultsOutput) {
      fs.writeFileSync(
        this._options.testCaseResultsOutput,
        JSON.stringify(this._testCaseResults, null, 2),
        {
          encoding: 'utf8',
        },
      );
    }
  }
}

module.exports = RetryReporter;
