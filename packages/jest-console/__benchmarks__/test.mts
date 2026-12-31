/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Measures what a call to `console.log` in a test costs, in whole runs of one
 * test file that makes many of them:
 *
 *   buffered  `verbose: false`, the default for several test files: the reporter
 *             prints all messages when the test file is done
 *   direct    `verbose: true`, the default for a single test file: every call
 *             prints its message at once
 *
 * This spawns the built CLI, so run `yarn build:js` first. Most of the cost is in
 * other packages: `jest-source-map` formats the stack of each call, and
 * `jest-message-util` filters it to find the line to print.
 *
 * To start the test, run:
 *   node packages/jest-console/__benchmarks__/test.mts
 *   node packages/jest-console/__benchmarks__/test.mts buffered
 *   node packages/jest-console/__benchmarks__/test.mts 5000 buffered
 *
 * The arguments are the number of calls and the case, both optional. Without a
 * number, a case runs with 2,000 and with 20,000 calls: if `per call` is clearly
 * higher at the larger size, a cost grows faster than the number of calls.
 * `startup` is the same fixture without calls, and `calls` is `total` minus
 * `startup`. To compare two revisions, use `yarn compare-benchmark`.
 *
 * Jest runs in one process here, so the cost of sending the messages from a
 * worker to the main process is not included.
 */

import * as assert from 'node:assert';
import * as os from 'node:os';
import * as path from 'node:path';
import fs from 'graceful-fs';
import {reportResult} from '../../../benchmarks/reportResult.mts';
import {sampleJestWallTimes} from '../../../benchmarks/sampleJestWallTimes.mts';
import {formatSamples, median} from '../../../benchmarks/samples.mts';

const DEFAULT_CALL_COUNTS = [2000, 20_000];

const CASES = {
  buffered: '--verbose=false',
  direct: '--verbose',
};
type Case = keyof typeof CASES;

const TEST_SOURCE = `
test('logs', () => {
  const callCount = Number(process.env.BENCHMARK_CALLS);
  for (let index = 0; index < callCount; index++) {
    console.log('message ' + index);
  }
});
`;

function writeFixture() {
  const manifest = {
    // Without `reporters`, Jest prints less when an AI agent runs it.
    jest: {reporters: ['default'], testEnvironment: 'node', transform: {}},
    name: 'jest-console-benchmark',
    private: true,
    version: '0.0.0',
  };
  fs.writeFileSync(
    path.join(root, 'package.json'),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );
  fs.writeFileSync(path.join(root, 'benchmark.test.js'), TEST_SOURCE);
}

function timeCalls(name: Case, callCount: number) {
  // The title, the message, an empty line and the line of the call.
  const entry =
    /^ +console\.log\n +message (\d+)\n\n +at .*benchmark\.test\.js:5:13\)$/gm;

  return sampleJestWallTimes(
    root,
    {
      BENCHMARK_CALLS: String(callCount),
      FORCE_COLOR: '0',
      // `JEST_JASMINE=1` in the shell makes Jest run `jest-jasmine2`.
      JEST_JASMINE: '',
    },
    {
      args: [CASES[name]],
      checkOutput(stdout, stderr) {
        const output = name === 'direct' ? stdout : stderr;
        const printed = Array.from(output.matchAll(entry), match =>
          Number(match[1]),
        );
        assert.deepStrictEqual(
          printed,
          Array.from({length: callCount}, (_, index) => index),
          `${name} did not print every message`,
        );
      },
    },
  );
}

const args = process.argv.slice(2);
const lastArg = args.at(-1);
const onlyCase =
  lastArg !== undefined && Object.hasOwn(CASES, lastArg)
    ? args.pop()
    : undefined;
const callCounts = args.length === 0 ? DEFAULT_CALL_COUNTS : args.map(Number);

if (
  args.length > 1 ||
  callCounts.some(
    callCount => !Number.isSafeInteger(callCount) || callCount < 1,
  )
) {
  throw new Error(
    `the arguments must be a number of calls, a case (${Object.keys(CASES).join(', ')}), or both in that order`,
  );
}

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jest-console-benchmark-'));

try {
  writeFixture();

  for (const name of Object.keys(CASES) as Array<Case>) {
    if (onlyCase !== undefined && name !== onlyCase) continue;

    const startupSamples = timeCalls(name, 0);
    const startup = median(startupSamples);

    for (const callCount of callCounts) {
      const totalSamples = timeCalls(name, callCount);
      const total = median(totalSamples);
      const calls = total - startup;
      const microsecondsPerCall = (calls * 1000) / callCount;

      console.log(
        [
          `${name.padEnd(8)} ${String(callCount).padStart(6)} calls`,
          `total ${total.toFixed(0)} ms`,
          `startup ${startup.toFixed(0)} ms`,
          `calls ${calls.toFixed(0)} ms`,
          `per call ${microsecondsPerCall.toFixed(1)} µs`,
          `(total samples ${formatSamples(totalSamples)}, startup samples ${formatSamples(startupSamples)})`,
        ].join(' | '),
      );
      reportResult({
        name: `${name}, ${callCount} calls: per call`,
        unit: 'µs',
        value: microsecondsPerCall,
      });
    }
  }
} finally {
  fs.rmSync(root, {force: true, recursive: true});
}
