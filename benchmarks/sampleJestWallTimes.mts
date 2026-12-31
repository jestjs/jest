/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as os from 'node:os';
import * as path from 'node:path';
import fs from 'graceful-fs';
import {UNCACHED_IN_BAND_ARGS, runJest} from './runJest.mts';

const RUNS = 5;

type Options = {
  /** Replaces `--silent`, which turns off the console of the tests. */
  args?: Array<string>;
  /** Runs after each run, outside the measured time. */
  checkOutput?: (stdout: string, stderr: string) => void;
};

/**
 * Runs the built CLI several times in `cwd`, without the transform cache and
 * without workers. Returns the wall times in ms, sorted.
 */
export function sampleJestWallTimes(
  cwd: string,
  env: NodeJS.ProcessEnv,
  {args = ['--silent'], checkOutput}: Options = {},
): Array<number> {
  const samples: Array<number> = [];
  const cacheDirectory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'jest-benchmark-cache-'),
  );
  try {
    // The first run is a warmup: it pays for the OS file cache the rest reuse.
    for (let run = 0; run <= RUNS; run++) {
      const {stderr, stdout, wall} = runJest(
        cwd,
        [
          `--cacheDirectory=${cacheDirectory}`,
          ...UNCACHED_IN_BAND_ARGS,
          ...args,
        ],
        env,
      );
      checkOutput?.(stdout, stderr);
      if (run > 0) {
        samples.push(wall);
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
