/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {spawnSync} from 'node:child_process';
import * as os from 'node:os';
import * as path from 'node:path';
import fs from 'graceful-fs';

const RUNS = 5;

const JEST_BIN = path.resolve(
  import.meta.dirname,
  '../packages/jest-cli/bin/jest.js',
);

type Options = {
  /** Replaces `--silent`, which turns off the console of the tests. */
  args?: Array<string>;
  /** Runs after each run, outside the measured time. */
  checkOutput?: (stdout: string, stderr: string) => void;
};

/** Runs the built CLI in `cwd`, and returns the wall times in ms, sorted. */
export function timeJest(
  cwd: string,
  env: NodeJS.ProcessEnv,
  {args = ['--silent'], checkOutput}: Options = {},
): Array<number> {
  const samples: Array<number> = [];
  // `--no-cache` turns off reading. Jest still writes its file index and the test
  // timings.
  const cacheDirectory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'jest-benchmark-cache-'),
  );
  try {
    // The first run is a warmup: it pays for the OS file cache the rest reuse.
    for (let run = 0; run <= RUNS; run++) {
      const start = process.hrtime.bigint();
      const result = spawnSync(
        process.execPath,
        [
          JEST_BIN,
          `--cacheDirectory=${cacheDirectory}`,
          '--no-cache',
          '--no-watchman',
          '--runInBand',
          ...args,
        ],
        {
          cwd,
          env: {...process.env, ...env},
          maxBuffer: Infinity,
          stdio: 'pipe',
        },
      );
      if (result.status !== 0) {
        if (result.stderr) {
          console.error(result.stderr.toString());
        }
        throw new Error(`the fixture in ${cwd} failed to run`, {
          cause: result.error,
        });
      }
      const elapsed = Number(process.hrtime.bigint() - start) / 1e6;
      checkOutput?.(result.stdout.toString(), result.stderr.toString());
      if (run > 0) {
        samples.push(elapsed);
      }
    }
  } finally {
    fs.rmSync(cacheDirectory, {force: true, recursive: true});
  }
  return samples.sort((left, right) => left - right);
}

export const median = (sortedSamples: Array<number>) =>
  sortedSamples[Math.floor(sortedSamples.length / 2)];

export const formatSamples = (samples: Array<number>) =>
  samples.map(sample => sample.toFixed(0)).join(' ');
