/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {tmpdir} from 'os';
import * as path from 'path';
import {isJestJasmineRun} from '@jest/test-utils';
import {
  cleanup,
  generateTestFilesToForceUsingWorkers,
  writeFiles,
} from '../Utils';
import runJest from '../runJest';

const DIR = path.resolve(tmpdir(), 'fatal-worker-error');

beforeEach(() => cleanup(DIR));
afterAll(() => cleanup(DIR));

test('fails a test that terminates the worker with a fatal error', () => {
  const testFiles = {
    ...generateTestFilesToForceUsingWorkers(),
    '__tests__/fatalWorkerError.test.js': `
      test('fatal worker error', () => {
        process.exit(134);
      });
    `,
  };

  writeFiles(DIR, {
    ...testFiles,
    'package.json': '{}',
  });

  const {exitCode, stderr} = runJest(DIR, ['--maxWorkers=2']);

  const numberOfTestsPassed = (stderr.match(/\bPASS\b/g) || []).length;

  expect(exitCode).not.toBe(0);
  expect(numberOfTestsPassed).toBe(Object.keys(testFiles).length - 1);
  expect(stderr).toContain('FAIL __tests__/fatalWorkerError.test.js');
  expect(stderr).toContain(
    'Jest worker encountered 4 child process exceptions, exceeding retry limit',
  );
  // jest-jasmine2 doesn't report which tests are running.
  if (!isJestJasmineRun()) {
    expect(stderr).toContain(
      'Running when this happened:\n      fatal worker error\n',
    );
  }
});

test('names the test that was running when the worker ran out of memory', () => {
  writeFiles(DIR, {
    ...generateTestFilesToForceUsingWorkers(),
    '__tests__/outOfMemory.test.js': `
      const {setFlagsFromString} = require('v8');

      test('small', () => {});
      describe('group', () => {
        test('too large', () => {
          setFlagsFromString('--max-old-space-size=1');
          const list = [];
          for (;;) list.push(Array.from({length: 1000}, () => ({})));
        });
      });
    `,
    'package.json': '{}',
  });

  const {exitCode, stderr} = runJest(DIR, ['--maxWorkers=2']);

  expect(exitCode).toBe(1);
  expect(stderr).toContain('Jest worker ran out of memory and crashed\n');
  if (!isJestJasmineRun()) {
    expect(stderr).toContain(
      'crashed\n\n    Running when this happened:\n      group too large\n',
    );
  }
});
