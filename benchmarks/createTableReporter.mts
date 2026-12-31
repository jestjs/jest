/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {BenchNode} from 'bench-node';
import {getMean} from './getMean.mts';
import {reportResult} from './reportResult.mts';

const nanosecondsPerUnit = {ms: 1e6, µs: 1e3};

export const createTableReporter =
  (unit: keyof typeof nanosecondsPerUnit) =>
  (results: Array<BenchNode.BenchmarkResult>) => {
    const convert = (nanoseconds: number) =>
      nanoseconds / nanosecondsPerUnit[unit];
    const format = (nanoseconds: number) => convert(nanoseconds).toFixed(3);

    console.log(`| name | mean ${unit} | min..max |`);
    console.log('| :--- | ---: | :--- |');

    for (const result of results) {
      const {histogram, name} = result;
      const mean = getMean(result);
      const min = format(histogram.min);
      const max = format(histogram.max);
      console.log(`| ${name} | ${format(mean)} | ${min}..${max} |`);
      reportResult({name, unit, value: convert(mean)});
    }
  };
