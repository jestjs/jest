/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import fs from 'graceful-fs';
import type {Test, TestResult} from '@jest/test-result';

/**
 * Writes the heap of each test file to `BENCHMARK_HEAP_FILE`, in the order the
 * files ran. Does nothing in a run without that variable.
 */
export default class HeapUsageReporter {
  private readonly heaps: Array<number> = [];

  onTestFileResult(_test: Test, result: TestResult) {
    if (result.memoryUsage !== undefined) {
      this.heaps.push(result.memoryUsage);
    }
  }

  onRunComplete() {
    const heapFile = process.env.BENCHMARK_HEAP_FILE;
    if (heapFile) {
      fs.writeFileSync(heapFile, JSON.stringify(this.heaps));
    }
  }
}
