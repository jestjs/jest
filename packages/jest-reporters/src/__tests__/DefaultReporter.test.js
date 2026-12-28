/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import DefaultReporter from '../DefaultReporter';

jest.mock('jest-util', () => ({
  ...jest.requireActual('jest-util'),
  // This is not a CI environment, which removes all output by default.
  isInteractive: true,
}));

const aggregatedResults = {};
const options = {};
const testCase = {
  context: {config: {rootDir: '/'}},
  duration: 0,
  path: '/foo',
};
const testResult = {
  snapshot: {
    added: 0,
    fileDeleted: true,
    matched: 1,
    unchecked: 0,
    unmatched: 0,
    updated: 0,
  },
  testFilePath: '/foo',
  testResults: [],
};

let stdout;

let oldIsTTY;
let oldStderr;
let oldStdout;

beforeEach(() => {
  jest.useFakeTimers();

  oldIsTTY = process.stdin.isTTY;
  oldStdout = process.stdout.write;
  oldStderr = process.stderr.write;

  // We mock stderr (even if we do not use it right now on the tests) to avoid
  // fake reporters created while testing to mess with the real output of the
  // tests itself.
  process.stdin.isTTY = true;
  process.stderr.write = jest.fn();
  stdout = process.stdout.write = jest.fn();
});

afterEach(() => {
  process.stdin.isTTY = oldIsTTY;
  process.stderr.write = oldStderr;
  process.stdout.write = oldStdout;
});

test('normal output, everything goes to stdout', () => {
  const reporter = new DefaultReporter({rootDir: '', useStderr: false});

  reporter.onRunStart(aggregatedResults, options);
  reporter.onTestStart(testCase);
  reporter.onTestResult(testCase, testResult, aggregatedResults);
  reporter.onRunComplete();

  jest.runAllTimers();

  expect(stdout).toHaveBeenCalled();
});

test('when using stderr as output, no stdout call is made', () => {
  const reporter = new DefaultReporter({rootDir: '', useStderr: true});

  reporter.onRunStart(aggregatedResults, options);
  reporter.onTestStart(testCase);
  reporter.onTestResult(testCase, testResult, aggregatedResults);
  reporter.onRunComplete();

  jest.runAllTimers();

  expect(stdout).not.toHaveBeenCalled();
});

test('prints the output of every test file when its result arrives', () => {
  const reporter = new DefaultReporter({rootDir: '', useStderr: true});
  reporter.onRunStart(aggregatedResults, options);

  for (const output of ['first file', 'second file']) {
    reporter.onTestStart(testCase);
    process.stdout.write(output);
    reporter.onTestResult(testCase, testResult, aggregatedResults);

    expect(stdout).toHaveBeenLastCalledWith(output);
  }
});

test('prints output that a test writes to stdout after 100 ms', () => {
  const reporter = new DefaultReporter({rootDir: '', useStderr: true});
  reporter.onRunStart(aggregatedResults, options);

  for (const output of ['first', 'second']) {
    process.stdout.write(output);
    process.stdout.write(' output');
    jest.advanceTimersByTime(99);
    expect(stdout).not.toHaveBeenCalledWith(`${output} output`);

    jest.advanceTimersByTime(1);
    expect(stdout).toHaveBeenLastCalledWith(`${output} output`);
  }
});

test('updates the status 100 ms after a test finishes', () => {
  const reporter = new DefaultReporter({rootDir: '', useStderr: false});
  reporter.onRunStart(aggregatedResults, options);
  jest.advanceTimersByTime(100);

  for (let i = 0; i < 2; i++) {
    reporter.testFinished(testCase.context.config, testResult, {});
    stdout.mockClear();
    jest.advanceTimersByTime(99);
    expect(stdout).not.toHaveBeenCalled();

    jest.advanceTimersByTime(1);
    expect(stdout).toHaveBeenCalled();
  }
});

// The process can't exit while a timer is pending.
test('leaves no timers behind when the run completes', () => {
  const reporter = new DefaultReporter({rootDir: '', useStderr: true});
  reporter.onRunStart(aggregatedResults, options);
  reporter.onTestStart(testCase);
  reporter.onTestResult(testCase, testResult, aggregatedResults);
  process.stdout.write('late ');
  process.stdout.write('output');
  expect(jest.getTimerCount()).toBeGreaterThan(0);

  reporter.onRunComplete();

  expect(jest.getTimerCount()).toBe(0);
  expect(stdout).toHaveBeenLastCalledWith('late output');
});
