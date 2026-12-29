/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'path';
import {skipSuiteOnJasmine} from '@jest/test-utils';
import {extractSortedSummary} from '../Utils';
import runJest from '../runJest';

const dir = path.resolve(__dirname, '../promise-async-handling');

skipSuiteOnJasmine();

test('fails because of unhandled promise rejection in test', () => {
  const {stderr, exitCode} = runJest(dir, ['unhandledRejectionTest.test.js']);

  expect(exitCode).toBe(1);
  expect(stderr).toContain('Unhandled promise rejection');
  const sortedSummary = extractSortedSummary(stderr);
  expect(sortedSummary).toMatchSnapshot();
});

test.each(['test body', 'afterAll'])(
  'reports the assertion and the unhandled rejection from a failing %s',
  location => {
    const {stderr, exitCode} = runJest(dir, [
      'unhandledRejectionWithAssertion.test.js',
      '--waitForUnhandledRejections=false',
      `--testNamePattern=^${location}`,
    ]);

    expect(exitCode).toBe(1);
    expect(stderr).toContain('Expected: 2');
    expect(stderr).toContain('Received: 3');
    expect(stderr.match(/Unhandled promise rejection/g)).toHaveLength(1);
    expect(stderr).toMatch(/Cause:\s+Task failed/);
  },
);

test.each([
  ['unhandledRejectionAtEnd', 'passing test', 'Rejected in test'],
  ['unhandledRejectionAtEnd', 'afterAll', 'Rejected in afterAll'],
  ['unhandledRejectionOnLoad', 'passes', 'Rejected while loading'],
  ['unhandledRejectionWithAssertion', 'expected failure', 'Task failed'],
])(
  'reports a rejection from %s (%s) even when tests pass',
  (file, name, cause) => {
    const {exitCode, stderr} = runJest(dir, [
      `${file}.test.js`,
      '--waitForUnhandledRejections=false',
      `--testNamePattern=^${name}`,
    ]);

    expect(exitCode).toBe(1);
    expect(stderr).toContain('Test Suites: 1 failed');
    expect(stderr).toContain('Unhandled promise rejection');
    expect(stderr).toContain(cause);
  },
);

test('reports a rejection during test collection as a load error', () => {
  const {exitCode, stdout} = runJest(dir, [
    'unhandledRejectionOnLoad.test.js',
    '--waitForUnhandledRejections=false',
    '--collectTests',
  ]);

  expect(exitCode).toBe(1);
  expect(stdout).toMatch(/Cause:\s+Rejected while loading/);
  expect(stdout).toMatch(/Cause:\s+Original failure/);
  expect(stdout.match(/Cause:/g)).toHaveLength(2);
  expect(stdout).not.toContain('[cause]:');
  expect(stdout).not.toContain('jestAdapterInit');
  expect(stdout).toMatch(/unhandledRejectionOnLoad\.test\.js:\d+:\d+/);
  expect(stdout).toContain('1 test suite(s) failed to load');
});

test('reports both a failed assertion and a throw from a timer', () => {
  const {exitCode, stderr} = runJest(dir, [
    'unhandledRejectionWithAssertion.test.js',
    '--waitForUnhandledRejections=false',
    '--testNamePattern=^stray timer',
  ]);

  expect(exitCode).toBe(1);
  expect(stderr).toContain('Expected: 2');
  expect(stderr).toContain('Received: 3');
  expect(stderr).toContain('Timer failed');
  expect(stderr).toContain('Test Suites: 1 failed');
});

test.each([false, true])(
  'reports rejections after window.close() with waitForUnhandledRejections=%s',
  wait => {
    const {exitCode, stderr} = runJest(
      dir,
      [
        'unhandledRejectionAtEnd.test.js',
        '--env=jsdom',
        `--waitForUnhandledRejections=${wait}`,
        '--testNamePattern=^closed window',
      ],
      {timeout: 15_000},
    );

    expect(exitCode).toBe(1);
    expect(stderr).toContain('Rejected after close');
    expect(stderr).toContain('Test Suites: 1 failed');
  },
);

test.each([false, true])(
  'keeps the rejection on the failed attempt with entireDescribe=%s',
  entireDescribe => {
    const {exitCode, stderr} = runJest(
      dir,
      ['unhandledRejectionRetry.test.js', '--waitForUnhandledRejections=false'],
      {env: {RETRY_DESCRIBE: String(entireDescribe)}},
    );

    expect(exitCode).toBe(0);
    expect(stderr.match(/Unhandled promise rejection/g)).toHaveLength(1);
    expect(stderr).toContain('First attempt');
    expect(stderr).toContain('Timer from the first attempt');
    expect(stderr).toContain('Expected: 2');
  },
);

test('fails because of unhandled promise rejection in beforeAll hook', () => {
  const {stderr, exitCode} = runJest(dir, [
    'unhandledRejectionBeforeAll.test.js',
  ]);

  expect(exitCode).toBe(1);
  const sortedSummary = extractSortedSummary(stderr);
  expect(sortedSummary).toMatchSnapshot();
});

test('fails because of unhandled promise rejection in beforeEach hook', () => {
  const {stderr, exitCode} = runJest(dir, [
    'unhandledRejectionBeforeEach.test.js',
  ]);

  expect(exitCode).toBe(1);
  const sortedSummary = extractSortedSummary(stderr);
  expect(sortedSummary).toMatchSnapshot();
});

test('fails because of unhandled promise rejection in afterEach hook', () => {
  const {stderr, exitCode} = runJest(dir, [
    'unhandledRejectionAfterEach.test.js',
  ]);

  expect(exitCode).toBe(1);
  const sortedSummary = extractSortedSummary(stderr);
  expect(sortedSummary).toMatchSnapshot();
});

test('fails because of unhandled promise rejection in afterAll hook', () => {
  const {stderr, exitCode} = runJest(dir, [
    'unhandledRejectionAfterAll.test.js',
  ]);

  expect(exitCode).toBe(1);
  const sortedSummary = extractSortedSummary(stderr);
  expect(sortedSummary).toMatchSnapshot();
});

test('reports the cause of an unhandled rejection', () => {
  const {stderr, exitCode} = runJest(dir, [
    'unhandledRejectionWithCause.test.js',
  ]);

  expect(exitCode).toBe(1);
  // The unhandled path hands `formatExecError` the errors themselves, so the
  // cause is rendered rather than serialized with a `[cause]:` marker.
  expect(stderr).toContain('Cause:');
  expect(stderr).not.toContain('[cause]:');
  expect(extractSortedSummary(stderr)).toMatchSnapshot();
});

test('reports the inner errors of an unhandled AggregateError rejection', () => {
  const {stderr, exitCode} = runJest(dir, [
    'unhandledRejectionAggregate.test.js',
  ]);

  expect(exitCode).toBe(1);
  expect(stderr).toContain('Errors contained in AggregateError:');
  expect(stderr).not.toContain('[errors]:');
  expect(extractSortedSummary(stderr)).toMatchSnapshot();
});

test('succeeds for async handled promise rejections', () => {
  const {stderr, exitCode} = runJest(dir, ['rejectionHandled.test.js']);

  expect(exitCode).toBe(0);
  const sortedSummary = extractSortedSummary(stderr);
  expect(sortedSummary).toMatchSnapshot();
});
