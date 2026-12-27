/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'path';
import * as fs from 'graceful-fs';
import {cleanup} from '../Utils';
import runJest from '../runJest';

const snapshotDir = path.resolve(
  __dirname,
  '../snapshot-resolver/__snapshots__',
);
const snapshotFile = path.resolve(snapshotDir, 'snapshot.test.js.snap');

describe('Custom snapshot resolver', () => {
  beforeEach(() => cleanup(snapshotDir));
  afterAll(() => cleanup(snapshotDir));

  it.each(['js', 'mjs'])('resolves snapshots using .%s', ext => {
    const result = runJest('snapshot-resolver', [
      '-w=1',
      '--ci=false',
      `--snapshotResolver=<rootDir>/customSnapshotResolver.${ext}`,
    ]);

    expect(result.exitCode).toBe(0);
    expect(result.stderr).toMatch('1 snapshot written from 1 test suite');
    expect(fs.readFileSync(snapshotFile, 'utf8')).toContain(
      'snapshots are written to custom location 1',
    );
  });
});
