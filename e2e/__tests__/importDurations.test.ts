/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import type {ImportDurations} from '@jest/test-result';
import {onNodeVersions} from '@jest/test-utils';
import runJest, {json as runWithJson} from '../runJest';

const DIR = path.resolve(__dirname, '../import-durations');

const getDurations = (
  args: Array<string>,
  options?: Parameters<typeof runWithJson>[2],
) => {
  const {json} = runWithJson(DIR, args, options);
  const durations: ImportDurations = Object.fromEntries(
    Object.entries(json.importDurations ?? {}).map(([file, duration]) => [
      path.relative(DIR, file).replaceAll('\\', '/'),
      duration,
    ]),
  );
  return {durations, json};
};

// The limit makes Jest use workers, even for two fast test files.
test.each([['--runInBand'], ['--workerIdleMemoryLimit=2GB']])(
  'sums the import durations over all test files with %s',
  mode => {
    const {durations} = getDurations([
      '--logImportDurations',
      mode,
      '/[ab].test',
    ]);

    // No test files, and no files of Jest.
    expect(Object.keys(durations).sort()).toEqual([
      'src/__mocks__/service.js',
      'src/index.js',
      'src/slow.js',
      'wait.js',
    ]);
    const {'src/index.js': index, 'src/slow.js': slow} = durations;
    expect(index.count).toBe(3);
    expect(slow.count).toBe(3);
    expect(slow.selfTime).toBeGreaterThanOrEqual(150);
    expect(index.totalTime).toBeGreaterThanOrEqual(slow.totalTime);
    expect(index.selfTime).toBeCloseTo(index.totalTime - slow.totalTime);
    expect(durations['src/__mocks__/service.js'].count).toBe(1);
  },
);

test('prints the slowest imports before the summary', () => {
  const {stderr} = runJest(DIR, ['--logImportDurations', '/[ab].test']);

  expect(stderr).toMatch(
    /\n\nSlowest imports \(4 of 4 modules, summed over all test files\)\n +Total +Self +Loads {2}Module\n( +\d+\.\d{3} s){2} +3 {2}src[/\\]index\.js\n( +\d+\.\d{3} s){2} +3 {2}src[/\\]slow\.js\n[\s\S]+\n\nTest Suites:/,
  );
});

test('measures nothing by default', () => {
  const {json, stderr} = runWithJson(DIR, ['/[ab].test']);

  expect(json).not.toHaveProperty('importDurations');
  expect(stderr).not.toContain('Slowest imports');
});

onNodeVersions('>=24.9.0', () => {
  test('measures a required ES module with its imports', () => {
    const {durations} = getDurations(['--logImportDurations', 'esm.test'], {
      nodeOptions: '--experimental-vm-modules --no-warnings',
    });

    expect(Object.keys(durations).sort()).toEqual([
      'esm/index.mjs',
      'esm/syntax.js',
    ]);
    expect(durations['esm/index.mjs'].count).toBe(1);
    expect(durations['esm/syntax.js'].count).toBe(1);
  });
});

test('prints nothing if the test files import nothing', () => {
  const {json, stderr} = runWithJson(DIR, [
    '--logImportDurations',
    'no-imports',
  ]);

  expect(json.importDurations).toEqual({});
  expect(stderr).not.toContain('Slowest imports');
});

test.each([[[]], [['--logImportDurations']]])(
  'works with a custom runtime that does not measure imports and %j',
  args => {
    const {json, stderr} = runWithJson(DIR, [
      '--runtime=<rootDir>/oldRuntime.js',
      '/a.test',
      ...args,
    ]);

    expect(json.numPassedTests).toBe(1);
    expect(stderr).not.toContain('Slowest imports');
  },
);
