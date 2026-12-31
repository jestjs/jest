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

/**
 * Runs the built CLI in `cwd` once, and returns the heap of each test file in
 * bytes, in the order the files ran. Jest reads it after a forced GC, when the
 * file's tests are done and before its teardown. The fixture's `reporters` must
 * include `benchmarks/heapUsageReporter.mts`.
 */
export function runJestWithHeapUsage(
  cwd: string,
  env: NodeJS.ProcessEnv,
): Array<number> {
  const temporaryDirectory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'jest-benchmark-heap-'),
  );
  try {
    const heapFile = path.join(temporaryDirectory, 'heap.json');
    runJest(
      cwd,
      [
        `--cacheDirectory=${path.join(temporaryDirectory, 'cache')}`,
        ...UNCACHED_IN_BAND_ARGS,
        '--silent',
        '--logHeapUsage',
      ],
      {...env, BENCHMARK_HEAP_FILE: heapFile},
      ['--expose-gc'],
    );

    const heaps: Array<number> = JSON.parse(fs.readFileSync(heapFile, 'utf8'));
    if (heaps.length === 0) {
      throw new Error(`the run in ${cwd} recorded no heap`);
    }
    return heaps;
  } finally {
    fs.rmSync(temporaryDirectory, {force: true, recursive: true});
  }
}
