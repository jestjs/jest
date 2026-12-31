/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {BenchNode} from 'bench-node';

/**
 * The mean time of one operation in ns. `opsSec` includes the outliers that
 * `bench-node` removes from the samples.
 */
export function getMean({histogram}: BenchNode.BenchmarkResult) {
  // The types describe the histogram of `node:perf_hooks`, which has no samples.
  const {sampleData} = histogram as unknown as {sampleData: Array<number>};
  return (
    sampleData.reduce((sum, sample) => sum + sample, 0) / sampleData.length
  );
}
