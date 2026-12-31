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

type RunOptions = {
  cacheDirectory: string;
  cwd: string;
  env: NodeJS.ProcessEnv;
  jestArgs: Array<string>;
  nodeArgs?: Array<string>;
};

function runJest({
  cacheDirectory,
  cwd,
  env,
  jestArgs,
  nodeArgs = [],
}: RunOptions) {
  const result = spawnSync(
    process.execPath,
    [
      ...nodeArgs,
      JEST_BIN,
      `--cacheDirectory=${cacheDirectory}`,
      '--no-cache',
      '--no-watchman',
      '--runInBand',
      ...jestArgs,
    ],
    {
      cwd,
      env: {...process.env, ...env},
      maxBuffer: Infinity,
      stdio: 'pipe',
    },
  );
  if (result.status === 0) {
    return result;
  }

  if (result.stderr) {
    console.error(result.stderr.toString());
  }
  throw new Error(`the fixture in ${cwd} failed to run`, {
    cause: result.error,
  });
}

// `--no-cache` turns off reading. Jest still writes its file index and the test
// timings.
const createCacheDirectory = () =>
  fs.mkdtempSync(path.join(os.tmpdir(), 'jest-benchmark-cache-'));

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
  const cacheDirectory = createCacheDirectory();
  try {
    // The first run is a warmup: it pays for the OS file cache the rest reuse.
    for (let run = 0; run <= RUNS; run++) {
      const start = process.hrtime.bigint();
      const result = runJest({cacheDirectory, cwd, env, jestArgs: args});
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

/**
 * Runs the built CLI in `cwd` once, and returns the heap of each test file in
 * bytes, in the order the files ran. Jest reads it after a forced GC, when the
 * file's tests are done and before its teardown. The fixture's `reporters` must
 * include `benchmarks/heapUsageReporter.mts`.
 */
export function measureJestHeap(
  cwd: string,
  env: NodeJS.ProcessEnv,
): Array<number> {
  const cacheDirectory = createCacheDirectory();
  const heapFile = path.join(cacheDirectory, 'benchmark-heap.json');
  try {
    runJest({
      cacheDirectory,
      cwd,
      env: {...env, BENCHMARK_HEAP_FILE: heapFile},
      jestArgs: ['--silent', '--logHeapUsage'],
      nodeArgs: ['--expose-gc'],
    });
    const heaps: Array<number> = JSON.parse(fs.readFileSync(heapFile, 'utf8'));
    if (heaps.length === 0) {
      throw new Error(`the run in ${cwd} recorded no heap`);
    }
    return heaps;
  } finally {
    fs.rmSync(cacheDirectory, {force: true, recursive: true});
  }
}

export const median = (sortedSamples: Array<number>) =>
  sortedSamples[Math.floor(sortedSamples.length / 2)];

export const formatSamples = (samples: Array<number>) =>
  samples.map(sample => sample.toFixed(0)).join(' ');
