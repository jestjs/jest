/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

const fs = require('node:fs');

const statuses = {error: 'failed', warning: 'warn'};

const makeAssertionResult = (status, title) => ({
  ancestorTitles: [],
  duration: 1,
  failureDetails: [],
  failureMessages: status === 'passed' ? [] : [title],
  fullName: title,
  location: null,
  numPassingAsserts: 0,
  status,
  title,
});

// Reports every `// error: <message>` and `// warning: <message>` comment
module.exports = function lint(testPath) {
  const source = fs.readFileSync(testPath, 'utf8');
  const problems = source.matchAll(/^\/\/ (error|warning): (.+)$/gm).toArray();
  const testResults =
    problems.length > 0
      ? problems.map(([, severity, message]) =>
          makeAssertionResult(statuses[severity], message),
        )
      : [makeAssertionResult('passed', 'no problems')];
  const count = status =>
    testResults.filter(result => result.status === status).length;
  const numWarnTests = count('warn');

  return {
    failureMessage: problems
      .map(([, severity, message]) => `  ${severity}: ${message}\n`)
      .join(''),
    leaks: false,
    numFailingTests: count('failed'),
    numPassingTests: count('passed'),
    numPendingTests: 0,
    numTodoTests: 0,
    // Left out without warnings, like in runners that do not support them
    ...(numWarnTests > 0 && {numWarnTests}),
    openHandles: [],
    perfStats: {end: 0, runtime: 0, slow: false, start: 0},
    skipped: false,
    snapshot: {
      added: 0,
      fileDeleted: false,
      matched: 0,
      unchecked: 0,
      uncheckedKeys: [],
      unmatched: 0,
      updated: 0,
    },
    testFilePath: testPath,
    testResults,
  };
};
