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
import runJest from '../runJest';

const DIR = path.resolve(tmpdir(), 'broken-snapshot-file');
const SNAPSHOT = path.join(DIR, '__tests__/__snapshots__/a.test.js.snap');
const BROKEN = [
  '// Jest Snapshot v1, https://jestjs.io/docs/snapshot-testing',
  'exports[`runs 1`] = `1`;',
  'exports[`skipped 1`] = `2',
].join('\n\n');

beforeEach(() => {
  cleanup(DIR);
  writeFiles(DIR, {
    '__tests__/__snapshots__/a.test.js.snap': BROKEN,
    '__tests__/a.test.js': `
      test('runs', () => expect(1).toMatchSnapshot());
      test.skip('skipped', () => expect(2).toMatchSnapshot());
    `,
    'package.json': JSON.stringify({jest: {testEnvironment: 'node'}}),
  });
});

afterAll(() => cleanup(DIR));

test.each(['--ci', '--ci=false'])('fails and keeps the file with %s', ci => {
  const {exitCode, stderr} = runJest(DIR, [ci]);

  expect(stderr).toContain('Cannot read the snapshot file');
  expect(exitCode).toBe(1);
  expect(fs.readFileSync(SNAPSHOT, 'utf8')).toBe(BROKEN);
});

test('writes the file again with --updateSnapshot', () => {
  const {exitCode} = runJest(DIR, ['--ci=false', '--updateSnapshot']);

  expect(exitCode).toBe(0);
  expect(fs.readFileSync(SNAPSHOT, 'utf8')).toContain(
    'exports[`runs 1`] = `1`;',
  );
});
