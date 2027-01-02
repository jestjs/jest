/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

'use strict';

module.exports = class ProjectReporter {
  constructor() {
    this.projects = {onTestCaseResult: [], onTestCaseStart: []};
  }

  onTestCaseStart(test) {
    this.projects.onTestCaseStart.push(test.context.config.displayName.name);
  }

  onTestCaseResult(test) {
    this.projects.onTestCaseResult.push(test.context.config.displayName.name);
  }

  onRunComplete() {
    console.log(JSON.stringify(this.projects));
  }
};
