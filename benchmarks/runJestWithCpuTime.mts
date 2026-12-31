/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as assert from 'node:assert';
import * as os from 'node:os';
import * as path from 'node:path';
import fs from 'graceful-fs';
import {runJest} from './runJest.mts';

const REPORT_CPU = `
const {appendFileSync} = require('fs');
appendFileSync(process.env.BENCHMARK_CPU_FILE, 'started\\n');
process.on('exit', () => {
  const {system, user} = process.cpuUsage();
  appendFileSync(
    process.env.BENCHMARK_CPU_FILE,
    (system + user) / 1000 + '\\n',
  );
});
`;

/**
 * Runs the built CLI once in `cwd`. Returns its output, the wall time in ms, and
 * the number of processes with their total CPU time in ms. Set a cache directory
 * in `args` or in the config, or Jest uses its normal one. `NODE_OPTIONS` from
 * `env` and from the shell is ignored.
 */
export function runJestWithCpuTime(
  cwd: string,
  args: Array<string>,
  env: NodeJS.ProcessEnv,
) {
  const temporaryDirectory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'jest-benchmark-cpu-'),
  );
  try {
    const cpuFile = path.join(temporaryDirectory, 'cpu.txt');
    const reportCpuFile = path.join(temporaryDirectory, 'reportCpu.js');
    fs.writeFileSync(reportCpuFile, REPORT_CPU);

    const {stderr, stdout, wall} = runJest(cwd, args, {
      ...env,
      BENCHMARK_CPU_FILE: cpuFile,
      // Node reads a quoted path like a JSON string.
      NODE_OPTIONS: `--require ${JSON.stringify(reportCpuFile)}`,
    });

    const lines = fs.readFileSync(cpuFile, 'utf8').trim().split('\n');
    const cpuPerProcess = lines.filter(line => line !== 'started').map(Number);
    const processes = lines.length - cpuPerProcess.length;
    // A process that Jest kills does not report its CPU time.
    assert.strictEqual(
      cpuPerProcess.length,
      processes,
      `${cpuPerProcess.length} of ${processes} processes reported CPU time`,
    );

    return {
      cpu: cpuPerProcess.reduce((sum, cpu) => sum + cpu, 0),
      processes,
      stderr,
      stdout,
      wall,
    };
  } finally {
    fs.rmSync(temporaryDirectory, {force: true, recursive: true});
  }
}
