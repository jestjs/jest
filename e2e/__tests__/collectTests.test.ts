/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {tmpdir} from 'node:os';
import * as path from 'node:path';
import * as fs from 'graceful-fs';
import {cleanup, writeFiles} from '../Utils';
import runJest, {json as runWithJson} from '../runJest';

const COUNT_KEYS = [
  'numFailedTests',
  'numPassedTests',
  'numPendingTests',
  'numTodoTests',
  'numTotalTestSuites',
  'numTotalTests',
] as const;

type Counts = Record<(typeof COUNT_KEYS)[number], number>;

const counts = (result: Counts): Counts =>
  Object.fromEntries(COUNT_KEYS.map(key => [key, result[key]])) as Counts;

describe('jest --collect-tests', () => {
  // `test.failing` (xfail) collection parity is only implemented for the
  // default circus runner, so tests that rely on the kitchenSink fixture (which
  // uses `test.failing`) run on circus only. Focus parity is supported on both
  // runners and is exercised by a dedicated test below.
  const testOnCircus = process.env.JEST_JASMINE ? test.skip : test;

  test('prints a tree and summary without executing tests', () => {
    const {exitCode, stdout} = runJest('each', [
      '--collect-tests',
      '--testPathPatterns=success',
    ]);

    expect(exitCode).toBe(0);
    expect(stdout).toContain('success.test.js');
    expect(stdout).toContain("The word red contains the letter 'e'");
    expect(stdout).toMatch(/Test suites:\s+1/);
    expect(stdout).toMatch(/Tests:\s+15 total/);
  });

  test('emits JSON with per-test status and the wouldRun flag', () => {
    const {exitCode, stdout} = runJest('each', [
      '--collect-tests',
      '--json',
      '--testPathPatterns=success',
    ]);

    expect(exitCode).toBe(0);
    const json = JSON.parse(stdout);
    expect(json.success).toBe(true);
    expect(json.numTotalTestSuites).toBe(1);

    const testFile = json.testResults[0];
    expect(testFile.name).toContain('success.test.js');
    // Every test in this fixture would run, so all collect to `passed` and are
    // flagged `wouldRun` (selected, but never executed).
    for (const assertion of testFile.assertionResults) {
      expect(assertion.status).toBe('passed');
      expect(assertion.wouldRun).toBe(true);
    }
  });

  testOnCircus('annotates skipped and todo tests in the tree', () => {
    const {exitCode, stdout} = runJest('collect-tests', [
      '--collect-tests',
      '--testPathPatterns=kitchenSink',
    ]);

    expect(exitCode).toBe(0);
    expect(stdout).toContain('explicitly skipped [skipped]');
    expect(stdout).toContain('write this later [todo]');
    expect(stdout).toContain('deeply nested passes\n'); // runnable: unannotated
  });

  test('surfaces test files that fail to load', () => {
    const {exitCode, stdout} = runJest('collect-tests-load-error', [
      '--collect-tests',
    ]);

    // A file that throws while loading cannot be collected: it is reported with
    // its error, and the exit code is non-zero.
    expect(exitCode).not.toBe(0);
    expect(stdout).toContain('boom while loading this test file');
    expect(stdout).toMatch(/test suite\(s\) failed to load/);
    expect(stdout).toContain('this one collects fine'); // healthy file still listed
  });

  // `jest-jasmine2` accepts a hook in a describe block without tests.
  testOnCircus('reports the same unhandled errors as a real run', () => {
    const args = ['--json', '--testPathPatterns=hookWithoutTests'];
    const real = runJest('collect-tests-unhandled-error', args);
    const collected = runJest('collect-tests-unhandled-error', [
      '--collect-tests',
      ...args,
    ]);
    const realJson = JSON.parse(real.stdout);
    const collectedJson = JSON.parse(collected.stdout);

    expect(collected.exitCode).toBe(1);
    expect(real.exitCode).toBe(1);
    expect(collectedJson.testResults[0].message).toContain(
      'Invalid: beforeEach() may not be used in a describe block containing no tests.',
    );
    expect(collectedJson.testResults[0].message).toBe(
      realJson.testResults[0].message,
    );
    expect(counts(collectedJson)).toEqual(counts(realJson));
  });

  testOnCircus.each(['--runInBand', '--maxWorkers=2'])(
    'collects a file with a rejected promise that a test handles with %s',
    flag => {
      const args = ['--json', '--testPathPatterns=handledRejection', flag];
      const real = runJest('collect-tests-unhandled-error', args);
      const collected = runJest('collect-tests-unhandled-error', [
        '--collect-tests',
        ...args,
      ]);

      expect(real.exitCode).toBe(0);
      expect(collected.exitCode).toBe(0);
      expect(counts(JSON.parse(collected.stdout))).toEqual(
        counts(JSON.parse(real.stdout)),
      );
    },
  );

  const esmOptions = {nodeOptions: '--experimental-vm-modules --no-warnings'};

  testOnCircus(
    'collects an ES module with a rejected promise that a test handles',
    () => {
      const args = ['--testPathPatterns=lateRejection'];
      const real = runJest(
        'collect-tests-unhandled-error',
        [...args, '--waitForUnhandledRejections'],
        esmOptions,
      );
      const collected = runJest(
        'collect-tests-unhandled-error',
        ['--collect-tests', ...args],
        esmOptions,
      );

      expect(real.exitCode).toBe(0);
      expect(collected.exitCode).toBe(0);
      expect(collected.stdout).toContain('handles the rejection');
    },
  );

  testOnCircus('reports an uncaught error while an ES module loads', () => {
    const {exitCode, stdout} = runJest(
      'collect-tests-unhandled-error',
      ['--collect-tests', '--testPathPatterns=uncaughtError'],
      esmOptions,
    );

    expect(exitCode).toBe(1);
    expect(stdout).toContain('thrown while loading');
  });

  test('does not execute test bodies (failing tests still exit 0)', () => {
    const {exitCode, stdout} = runJest('each', [
      '--collect-tests',
      '--testPathPatterns=failure',
    ]);

    expect(exitCode).toBe(0);
    expect(stdout).toContain('fails');
  });

  test.each(['--ci', '--updateSnapshot'])(
    'leaves obsolete snapshots alone with %s',
    flag => {
      const dir = fs.mkdtempSync(path.join(tmpdir(), 'jest-collect-'));
      const snapshot = '__snapshots__/deleted.test.js.snap';
      try {
        writeFiles(dir, {
          'active.test.js': "test('active', () => {});",
          'package.json': '{}',
          [snapshot]: 'keep this snapshot',
        });

        const {exitCode, json} = runWithJson(dir, ['--collect-tests', flag]);

        expect(exitCode).toBe(0);
        expect(json.numTotalTests).toBe(1);
        expect(fs.readFileSync(path.join(dir, snapshot), 'utf8')).toBe(
          'keep this snapshot',
        );
        expect(json.snapshot).toMatchObject({
          didUpdate: false,
          failure: false,
          filesRemoved: 0,
          filesRemovedList: [],
        });
      } finally {
        cleanup(dir);
      }
    },
  );

  test('exits 0 when no tests match', () => {
    const {exitCode, stdout} = runJest('each', [
      '--collect-tests',
      '--testPathPatterns=nonexistent',
    ]);

    expect(exitCode).toBe(0);
    expect(stdout).toContain('No tests found');
  });

  const noMatchArgs = [
    '--collect-tests',
    '--json',
    '--testPathPatterns=nonexistent',
  ];
  const emptyResults = {
    numTotalTestSuites: 0,
    numTotalTests: 0,
    success: true,
    testResults: [],
  };

  test('prints empty JSON results when no test files match', () => {
    const beforeRun = Date.now();
    const {exitCode, stdout} = runJest('each', noMatchArgs);

    expect(exitCode).toBe(0);
    const results = JSON.parse(stdout);
    expect(results).toMatchObject(emptyResults);
    expect(results.startTime).toBeGreaterThanOrEqual(beforeRun);
    expect(results.startTime).toBeLessThanOrEqual(Date.now());
  });

  test('replaces stale JSON in --outputFile when no test files match', () => {
    const dir = fs.mkdtempSync(path.join(tmpdir(), 'jest-collect-'));
    try {
      const outputFile = path.join(dir, 'results.json');
      fs.writeFileSync(outputFile, '{"numTotalTests":1}');
      const processor = path.resolve(
        __dirname,
        '../test-results-processor/processorAsync.js',
      );
      const {exitCode, stdout} = runJest('each', [
        ...noMatchArgs,
        `--outputFile=${outputFile}`,
        `--testResultsProcessor=${processor}`,
      ]);

      expect(exitCode).toBe(0);
      expect(JSON.parse(fs.readFileSync(outputFile, 'utf8'))).toMatchObject({
        ...emptyResults,
        processed: true,
      });
      expect(stdout).toBe('');
    } finally {
      cleanup(dir);
    }
  });

  // The fixture's runnable tests all pass, so the per-status breakdown collected
  // without execution matches a real run exactly — including `.each` expansion,
  // skips, todos, xfail, focus, and `--testNamePattern` deselection.
  testOnCircus.each([
    ['unfiltered', [] as Array<string>],
    ['--testNamePattern', ['--testNamePattern=passes']],
  ])('reports the same counts as a real run (%s)', (_label, args) => {
    const real = JSON.parse(
      runJest('collect-tests', ['--json', ...args]).stdout,
    );
    const collected = JSON.parse(
      runJest('collect-tests', ['--collect-tests', '--json', ...args]).stdout,
    );

    expect(real.numFailedTests).toBe(0);
    expect(counts(collected)).toEqual(counts(real));
    expect(collected.numPassedTests).toBeGreaterThan(0);
    expect(collected.numPendingTests).toBeGreaterThan(0);
  });

  // Focus (`test.only`/`fdescribe`) deselects the other tests in the file. Both
  // runners must collect the same per-status counts a real run produces; the
  // focused fixture has no `test.failing`, so jasmine parity holds here too.
  test('reports the same counts as a real run with focused tests', () => {
    const real = JSON.parse(
      runJest('collect-tests', ['--json', '--testPathPatterns=focused']).stdout,
    );
    const collected = JSON.parse(
      runJest('collect-tests', [
        '--collect-tests',
        '--json',
        '--testPathPatterns=focused',
      ]).stdout,
    );

    expect(real.numFailedTests).toBe(0);
    expect(real.numPassedTests).toBe(1);
    expect(real.numPendingTests).toBeGreaterThan(0);
    expect(counts(collected)).toEqual(counts(real));
  });

  testOnCircus('marks xfail (test.failing) entries as failing', () => {
    const {stdout} = runJest('collect-tests', [
      '--collect-tests',
      '--json',
      '--testPathPatterns=kitchenSink',
    ]);
    const xfail = JSON.parse(stdout).testResults[0].assertionResults.find(
      (assertion: {title: string}) =>
        assertion.title === 'known broken passes when it throws',
    );
    expect(xfail.failing).toBe(true);
  });
});
