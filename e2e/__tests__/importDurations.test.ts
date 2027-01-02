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

const esmOptions = {
  nodeOptions: '--experimental-vm-modules --no-warnings',
};
const esmFiles = [
  'esm/common.cjs',
  'esm/data.json',
  'esm/data.mjs',
  'esm/first.mjs',
  'esm/index.mjs',
  'esm/second.mjs',
  'wait.js',
];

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
  test.each([
    ['required', 'esm.test', [...esmFiles, 'esm/syntax.js']],
    ['imported', 'native.test', esmFiles],
  ])('measures each %s ES module', (_name, pattern, files) => {
    const {durations, json} = getDurations(
      ['--logImportDurations', pattern],
      esmOptions,
    );

    // Not the mock.
    expect(Object.keys(durations).sort()).toEqual(files.toSorted());
    expect(json).not.toHaveProperty('hasUnmeasuredImports');
    for (const {count} of Object.values(durations)) {
      expect(count).toBe(1);
    }
    const {
      'esm/common.cjs': common,
      'esm/data.mjs': data,
      'esm/first.mjs': first,
      'esm/index.mjs': index,
      'esm/second.mjs': second,
    } = durations;
    expect(common.selfTime).toBeGreaterThanOrEqual(25);
    expect(data.selfTime).toBeGreaterThanOrEqual(55);
    expect(first.selfTime).toBeGreaterThanOrEqual(37);
    expect(second.selfTime).toBeGreaterThanOrEqual(37);
    // The first importer has the time of a shared import.
    expect(first.totalTime).toBeGreaterThanOrEqual(
      first.selfTime + data.totalTime - 0.01,
    );
    expect(second.totalTime).toBeCloseTo(second.selfTime);
    const sum = Object.entries(durations)
      .filter(([file]) => file !== 'esm/syntax.js')
      .reduce((total, [, {selfTime}]) => total + selfTime, 0);
    expect(index.totalTime).toBeCloseTo(sum);
  });

  test('says that modules with a top-level await are left out', () => {
    const {durations, json} = getDurations(
      ['--logImportDurations', 'top-level-await'],
      esmOptions,
    );
    const {stderr} = runJest(
      DIR,
      ['--logImportDurations', 'top-level-await'],
      esmOptions,
    );

    expect(json.hasUnmeasuredImports).toBe(true);
    expect(durations['esm/second.mjs'].count).toBe(1);
    expect(durations).not.toHaveProperty(['esm/first.mjs']);
    expect(durations).not.toHaveProperty(['esm/awaits.mjs']);
    expect(stderr).toMatch(
      /esm[/\\]second\.mjs\n[\s\S]*\n\nSome ES modules were not measured, .+\n\nTest Suites:/,
    );
  });
});

onNodeVersions('<24.9.0', () => {
  test('says that imported ES modules are left out', () => {
    const {json, stderr} = runWithJson(
      DIR,
      ['--logImportDurations', 'native.test'],
      esmOptions,
    );

    expect(json.hasUnmeasuredImports).toBe(true);
    expect(stderr).toContain('Some ES modules were not measured, ');
  });
});

test('prints nothing if the test files import nothing', () => {
  const {json, stderr} = runWithJson(DIR, [
    '--logImportDurations',
    'no-imports',
  ]);

  expect(json.importDurations).toEqual({});
  expect(json).not.toHaveProperty('hasUnmeasuredImports');
  expect(stderr).not.toContain('Slowest imports');
  expect(stderr).not.toContain('not measured');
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
