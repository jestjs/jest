/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

'use strict';

const fs = require('node:fs');
const {inspect} = require('node:util');

// Coverage reaches reporters only as the total in `onRunComplete`.
const NOT_COMPARED = new Set([
  'coverage',
  'duration',
  'perfStats',
  'startAt',
  'startTime',
  'startedAt',
  'v8Coverage',
]);

// How Jest itself runs a test file differs between in band and in a worker.
const withoutRunnerFrames = text =>
  text
    .split('\n')
    .filter(line => !/^\s*at .*(?:jest-runner|node:internal)/.test(line))
    .join('\n');

// Shows the values of an error that `inspect` leaves out or prints as a stack.
function describeErrors(value, seen = new Map()) {
  if (typeof value === 'string') {
    return withoutRunnerFrames(value);
  }
  const isError = value instanceof Error;
  if (
    !isError &&
    !Array.isArray(value) &&
    Object.prototype.toString.call(value) !== '[object Object]'
  ) {
    return value;
  }
  if (seen.has(value)) {
    return seen.get(value);
  }

  const described = Array.isArray(value) ? [] : {isError};
  seen.set(value, described);
  const keys = isError
    ? ['name', 'message', 'stack', 'cause', 'errors', ...Object.keys(value)]
    : Object.keys(value);
  for (const key of keys) {
    described[key] = describeErrors(value[key], seen);
  }
  return described;
}

const describeValue = value =>
  inspect(describeErrors(value), {breakLength: 120, depth: 12, sorted: true});

// JSON has no `undefined`, and a missing property reads the same.
const comparable = value =>
  Object.fromEntries(
    Object.entries(value).filter(
      ([key, entry]) => entry !== undefined && !NOT_COMPARED.has(key),
    ),
  );

module.exports = class RecordingReporter {
  constructor() {
    this.calls = {};
  }

  record(test, hook, value) {
    this.calls[test.path] ??= [];
    this.calls[test.path].push(`${hook} ${describeValue(value)}`);
  }

  recordFileResult({testResults, ...result}) {
    return {...comparable(result), testResults: testResults.map(comparable)};
  }

  onTestFileStart(test) {
    this.record(test, 'onTestFileStart', test.context.config.displayName);
  }

  onTestCaseStart(test, info) {
    this.record(test, 'onTestCaseStart', comparable(info));
  }

  onTestCaseResult(test, result) {
    this.record(test, 'onTestCaseResult', comparable(result));
  }

  onTestFileResult(test, result) {
    this.record(test, 'onTestFileResult', {
      ...this.recordFileResult(result),
      project: test.context.config.displayName,
    });
  }

  onRunComplete(testContexts, {coverageMap, testResults, ...results}) {
    const recorded = {
      calls: this.calls,
      complete: describeValue({
        ...comparable(results),
        coveredFiles: coverageMap?.files().sort(),
        projects: [...testContexts].map(({config}) => config.rootDir).sort(),
        testResults: testResults
          .map(result => this.recordFileResult(result))
          .sort((a, b) => a.testFilePath.localeCompare(b.testFilePath)),
      }),
    };
    fs.writeFileSync('recorded.json', JSON.stringify(recorded));
  }
};
