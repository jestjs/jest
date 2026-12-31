/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {BenchNode} from 'bench-node';

const nanosecondsPerUnit = {ms: 1e6, µs: 1e3};

// `opsSec` includes the outliers that bench-node removes from the samples. Its
// types describe the histogram of `node:perf_hooks`, which has no samples.
function getMean(histogram: BenchNode.BenchmarkResult['histogram']) {
  const {sampleData} = histogram as unknown as {sampleData: Array<number>};
  return (
    sampleData.reduce((sum, sample) => sum + sample, 0) / sampleData.length
  );
}

export const createTableReporter =
  (unit: keyof typeof nanosecondsPerUnit) =>
  (results: Array<BenchNode.BenchmarkResult>) => {
    const format = (nanoseconds: number) =>
      (nanoseconds / nanosecondsPerUnit[unit]).toFixed(3);

    console.log(`| name | mean ${unit} | min..max |`);
    console.log('| :--- | ---: | :--- |');

    for (const {histogram, name} of results) {
      const mean = format(getMean(histogram));
      const min = format(histogram.min);
      const max = format(histogram.max);
      console.log(`| ${name} | ${mean} | ${min}..${max} |`);
    }
  };
