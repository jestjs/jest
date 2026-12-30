/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {BenchNode} from 'bench-node';

const nanosecondsPerUnit = {ms: 1e6, µs: 1e3};

export const createTableReporter =
  (unit: keyof typeof nanosecondsPerUnit) =>
  (results: Array<BenchNode.BenchmarkResult>) => {
    const format = (nanoseconds: number) =>
      (nanoseconds / nanosecondsPerUnit[unit]).toFixed(3);

    console.log(`| name | mean ${unit} | min..max |`);
    console.log('| :--- | ---: | :--- |');

    for (const {histogram, name, opsSec} of results) {
      const mean = format(1e9 / opsSec!);
      const min = format(histogram.min);
      const max = format(histogram.max);
      console.log(`| ${name} | ${mean} | ${min}..${max} |`);
    }
  };
