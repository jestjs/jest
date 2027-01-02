/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'path';
import {cleanup, extractSummary} from '../Utils';
import {json as runJestJson} from '../runJest';

const DIR = path.resolve(__dirname, '../snapshot-mock-fs');
const snapshotDir = path.resolve(DIR, '__tests__/__snapshots__');
const snapshotFile = path.resolve(snapshotDir, 'snapshot.test.js.snap');

const SETUP_FILE_DIR = path.resolve(
  __dirname,
  '../snapshot-mock-fs-setup-file',
);
const setupFileSnapshotDir = path.resolve(
  SETUP_FILE_DIR,
  '__tests__/__snapshots__',
);

beforeEach(() => {
  cleanup(snapshotDir);
  cleanup(setupFileSnapshotDir);
});
afterAll(() => {
  cleanup(snapshotDir);
  cleanup(setupFileSnapshotDir);
});

test('store snapshot even if fs is mocked', () => {
  const {json, exitCode, stderr} = runJestJson(DIR, ['--ci=false']);

  expect(exitCode).toBe(0);
  expect(json.numTotalTests).toBe(1);
  expect(json.numPassedTests).toBe(1);

  expect(stderr).toMatch('1 snapshot written from 1 test suite.');
  expect(extractSummary(stderr).summary).toMatchSnapshot();

  const content = require(snapshotFile);
  expect(content['snapshot 1']).toBe(`
{
  "foo": "bar",
}
`);
});

test('matches a stored snapshot if a setup file mocks fs.existsSync', () => {
  const firstRun = runJestJson(SETUP_FILE_DIR, ['--ci=false']);
  expect(firstRun.exitCode).toBe(0);
  expect(firstRun.json.snapshot.added).toBe(1);

  const secondRun = runJestJson(SETUP_FILE_DIR, ['--ci=false']);
  expect(secondRun.exitCode).toBe(0);
  expect(secondRun.json.snapshot).toMatchObject({
    added: 0,
    matched: 1,
    updated: 0,
  });
});
