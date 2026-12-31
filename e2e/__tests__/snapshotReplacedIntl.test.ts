/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'path';
import {cleanup} from '../Utils';
import {json as runJestJson} from '../runJest';

const DIR = path.resolve(__dirname, '../snapshot-replaced-intl');
const snapshotDir = path.resolve(DIR, '__tests__/__snapshots__');

beforeEach(() => cleanup(snapshotDir));
afterAll(() => cleanup(snapshotDir));

test('stores a snapshot if a setup file replaces Intl', () => {
  const {json, exitCode} = runJestJson(DIR, ['--ci=false']);

  expect(exitCode).toBe(0);
  expect(json.numPassedTests).toBe(1);
  expect(json.snapshot.added).toBe(1);
});
