/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {spawnSync} from 'node:child_process';
import * as path from 'node:path';

const JEST_BIN = path.resolve(
  import.meta.dirname,
  '../packages/jest-cli/bin/jest.js',
);

/**
 * `--no-cache` turns off reading. Jest still writes its file index and the test
 * timings, so pass a temporary `--cacheDirectory` too.
 */
export const UNCACHED_IN_BAND_ARGS = [
  '--no-cache',
  '--no-watchman',
  '--runInBand',
];

/**
 * Runs the built CLI once in `cwd`, with `env` on top of the environment of
 * this process. Returns its output and the wall time in ms. Throws if the run
 * fails.
 */
export function runJest(
  cwd: string,
  args: Array<string>,
  env: NodeJS.ProcessEnv,
  nodeArgs: Array<string> = [],
) {
  const start = performance.now();
  const result = spawnSync(process.execPath, [...nodeArgs, JEST_BIN, ...args], {
    cwd,
    env: {...process.env, ...env},
    maxBuffer: Infinity,
  });
  const wall = performance.now() - start;

  // Decoding here, not in `spawnSync`, keeps it out of `wall`. There is no
  // output if the process did not start.
  const stderr = result.stderr?.toString() ?? '';
  if (result.status !== 0) {
    const reason = result.signal ? ` (killed by ${result.signal})` : '';
    throw new Error(`the fixture in ${cwd} failed to run${reason}\n${stderr}`, {
      cause: result.error,
    });
  }

  return {stderr, stdout: result.stdout.toString(), wall};
}
