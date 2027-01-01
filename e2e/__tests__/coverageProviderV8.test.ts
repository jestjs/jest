/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {tmpdir} from 'os';
import * as path from 'path';
import * as fs from 'graceful-fs';
import {cleanup} from '../Utils';
import runJest from '../runJest';

const DIR = path.resolve(__dirname, '../coverage-provider-v8');

test('prints coverage with missing sourcemaps', () => {
  const sourcemapDir = path.join(DIR, 'no-sourcemap');

  const {stdout, exitCode} = runJest(
    sourcemapDir,
    ['--coverage', '--coverage-provider', 'v8'],
    {stripAnsi: true},
  );

  expect(exitCode).toBe(0);
  expect(stdout).toMatchSnapshot();
});

test('prints coverage with empty sourcemaps', () => {
  const sourcemapDir = path.join(DIR, 'empty-sourcemap');

  const {stdout, exitCode} = runJest(
    sourcemapDir,
    ['--coverage', '--coverage-provider', 'v8'],
    {stripAnsi: true},
  );

  expect(exitCode).toBe(0);
  expect(stdout).toMatchSnapshot();
});

test('reports coverage with `resetModules`', () => {
  const sourcemapDir = path.join(DIR, 'with-resetModules');

  const {stdout, exitCode} = runJest(
    sourcemapDir,
    ['--coverage', '--coverage-provider', 'v8'],
    {stripAnsi: true},
  );

  expect(exitCode).toBe(0);
  expect(stdout).toMatchSnapshot();
});

test('prints correct coverage report, if a CJS module is put under test without transformation', () => {
  const sourcemapDir = path.join(DIR, 'cjs-native-without-sourcemap');

  const {stdout, exitCode} = runJest(
    sourcemapDir,
    ['--coverage', '--coverage-provider', 'v8', '--no-cache'],
    {stripAnsi: true},
  );

  expect(exitCode).toBe(0);
  expect(stdout).toMatchSnapshot();
});

test('prints correct coverage report, if a TS module is transpiled by Babel to CJS and put under test', () => {
  const sourcemapDir = path.join(DIR, 'cjs-with-babel-transformer');

  const {stdout, exitCode} = runJest(
    sourcemapDir,
    ['--coverage', '--coverage-provider', 'v8', '--no-cache'],
    {stripAnsi: true},
  );

  expect(exitCode).toBe(0);
  expect(stdout).toMatchSnapshot();
});

test('prints correct coverage report, if an ESM module is put under test without transformation', () => {
  const sourcemapDir = path.join(DIR, 'esm-native-without-sourcemap');

  const {stdout, exitCode} = runJest(
    sourcemapDir,
    ['--coverage', '--coverage-provider', 'v8', '--no-cache'],
    {
      nodeOptions: '--experimental-vm-modules --no-warnings',
      stripAnsi: true,
    },
  );

  expect(exitCode).toBe(0);
  expect(stdout).toMatchSnapshot();
});

test('meets a coverage threshold for a file that only holds types', () => {
  const {stderr, exitCode} = runJest(
    path.join(DIR, 'cjs-with-babel-transformer'),
    [
      '--coverage',
      '--coverage-provider',
      'v8',
      '--coverage-threshold',
      '{"./types.ts": {"lines": 100}}',
      '--no-cache',
    ],
    {stripAnsi: true},
  );

  expect(stderr).not.toContain('Jest: Coverage');
  expect(exitCode).toBe(0);
});

test('prints correct coverage report, if a TS module is transpiled by custom transformer to ESM put under test', () => {
  const sourcemapDir = path.join(DIR, 'esm-with-custom-transformer');

  const {stdout, exitCode} = runJest(
    sourcemapDir,
    ['--coverage', '--coverage-provider', 'v8', '--no-cache'],
    {
      nodeOptions: '--experimental-vm-modules --no-warnings',
      stripAnsi: true,
    },
  );

  expect(exitCode).toBe(0);
  expect(stdout).toMatchSnapshot();
});

test('leaves out code that the test environment runs outside the sandbox', () => {
  const {stdout, exitCode} = runJest(
    path.join(DIR, 'used-by-test-environment'),
    ['--coverage', '--coverage-provider', 'v8', '--no-cache'],
    {stripAnsi: true},
  );

  expect(exitCode).toBe(0);
  expect(stdout).toMatchSnapshot();
});

test('reports code that only runs in child processes and worker threads', () => {
  const {stdout, exitCode} = runJest(
    path.join(DIR, 'child-processes'),
    ['--coverage', '--coverage-provider', 'v8', '--no-cache'],
    {stripAnsi: true},
  );

  expect(exitCode).toBe(0);
  expect(stdout).toMatchSnapshot();
});

test('vm script coverage generator', () => {
  const dir = path.resolve(__dirname, '../vmscript-coverage');
  const {stdout, exitCode} = runJest(
    dir,
    ['--coverage', '--coverage-provider', 'v8'],
    {stripAnsi: true},
  );

  expect(exitCode).toBe(0);
  expect(stdout).toMatchSnapshot();
});

test('reports code that only runs from `setupFiles`', () => {
  const {stdout, exitCode} = runJest(
    path.join(DIR, 'setup-files'),
    ['--coverage', '--coverage-provider', 'v8', '--no-cache'],
    {stripAnsi: true},
  );

  expect(exitCode).toBe(0);
  expect(stdout).toMatchSnapshot();
});

test('reports a file whose source map is missing', () => {
  const {stdout, exitCode} = runJest(
    path.join(DIR, 'missing-sourcemap-file'),
    ['--coverage', '--coverage-provider', 'v8', '--no-cache'],
    {stripAnsi: true},
  );

  expect(exitCode).toBe(0);
  expect(stdout).toMatchSnapshot();
});

test('reports no statements for a loaded file that only holds types', () => {
  const {stdout, exitCode} = runJest(
    path.join(DIR, 'loaded-types-only-file'),
    ['--coverage', '--coverage-provider', 'v8', '--no-cache'],
    {stripAnsi: true},
  );

  expect(exitCode).toBe(0);
  expect(stdout).toMatchSnapshot();
});

test('reports the right lines for an untransformed file with a shebang', () => {
  const {stdout, exitCode} = runJest(
    path.join(DIR, 'shebang'),
    ['--coverage', '--coverage-provider', 'v8', '--no-cache'],
    {stripAnsi: true},
  );

  expect(exitCode).toBe(0);
  expect(stdout).toMatchSnapshot();
});

test('reports the right lines when projects transform a file differently', () => {
  const {stdout, exitCode} = runJest(
    path.join(DIR, 'projects-with-different-transforms'),
    ['--coverage', '--coverage-provider', 'v8', '--no-cache'],
    {stripAnsi: true},
  );

  expect(exitCode).toBe(0);
  expect(stdout).toMatchSnapshot();
});

test('reports the other files when a script has no file on disk', () => {
  const {stderr, stdout, exitCode} = runJest(
    path.join(DIR, 'source-not-on-disk'),
    ['--coverage', '--coverage-provider', 'v8', '--no-cache'],
    {stripAnsi: true},
  );

  expect(exitCode).toBe(0);
  expect(stderr).toMatch(/Failed to collect coverage from .*generated\.js/);
  expect(stdout).toMatchSnapshot();
});

test.each([
  ['the source map', 'sourcemap-source-not-on-disk'],
  ['the transformer', 'sourcemap-without-sources-content'],
])(
  'shows the original source in the HTML report when only %s has it',
  (_, fixture) => {
    const coverageDirectory = path.join(tmpdir(), 'coverage-provider-v8-html');
    cleanup(coverageDirectory);

    const {exitCode} = runJest(
      path.join(DIR, fixture),
      [
        '--coverage',
        '--coverage-provider',
        'v8',
        '--coverage-reporters',
        'html',
        '--coverage-directory',
        coverageDirectory,
        '--no-cache',
      ],
      {stripAnsi: true},
    );

    expect(exitCode).toBe(0);
    expect(
      fs.readFileSync(path.join(coverageDirectory, 'original.ts.html'), 'utf8'),
    ).toContain('covered, uncovered');

    cleanup(coverageDirectory);
  },
);
