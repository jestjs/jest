/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

'use strict';

const path = require('node:path');
const {inspect} = require('node:util');

const TIMES = new Set(['duration', 'perfStats', 'startAt', 'startedAt']);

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
      ([key, entry]) => entry !== undefined && !TIMES.has(key),
    ),
  );

module.exports = class RecordingReporter {
  constructor() {
    this.calls = {};
  }

  record(testPath, hook, value) {
    const file = path.basename(testPath);
    this.calls[file] ??= [];
    this.calls[file].push(`${hook} ${describeValue(value)}`);
  }

  onTestCaseStart(test, info) {
    this.record(test.path, 'onTestCaseStart', comparable(info));
  }

  onTestCaseResult(test, result) {
    this.record(test.path, 'onTestCaseResult', comparable(result));
  }

  onTestFileResult(test, result) {
    this.record(test.path, 'onTestFileResult', {
      ...comparable(result),
      testResults: result.testResults.map(comparable),
    });
  }

  onRunComplete() {
    console.log(JSON.stringify(this.calls));
  }
};
