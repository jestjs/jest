/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import fs from 'graceful-fs';

export type Result = {
  /** Unique within one run, so it includes the size and the metric. */
  name: string;
  unit: string;
  /** Lower is better. */
  value: number;
};

/**
 * Appends the result as a line of JSON to `BENCHMARK_RESULTS_FILE`. Does nothing
 * without that variable.
 */
export function reportResult({name, unit, value}: Result) {
  const resultsFile = process.env.BENCHMARK_RESULTS_FILE;
  if (resultsFile) {
    fs.appendFileSync(resultsFile, `${JSON.stringify({name, unit, value})}\n`);
  }
}
