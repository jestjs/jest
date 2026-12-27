/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Measures call throughput on workers that are already running.
 *
 * To start the test, build the repo and run:
 *   node --allow-natives-syntax packages/jest-worker/__benchmarks__/test.mts empty
 *   node --allow-natives-syntax packages/jest-worker/__benchmarks__/test.mts loadTest
 */

import * as assert from 'node:assert';
import {fileURLToPath} from 'node:url';
import {Suite, chartReport} from 'bench-node';
import workerFarm from 'worker-farm';
import {Worker} from 'jest-worker';

const method = process.argv[2];
assert.ok(
  method === 'empty' || method === 'loadTest',
  'Pass a child method name: empty or loadTest',
);

const threads = 6;
// Long samples, so that each one sends thousands of calls.
const benchmarkOptions = {maxTime: 5, minTime: 0.5};

const jestWorker = new Worker(
  fileURLToPath(import.meta.resolve('./workers/jest_worker.mts')),
  {
    exposedMethods: [method],
    forkOptions: {execArgv: []},
    numWorkers: threads,
  },
) as Worker & Record<typeof method, () => Promise<unknown>>;
jestWorker.getStdout().pipe(process.stdout);
jestWorker.getStderr().pipe(process.stderr);
await jestWorker.start();

const farm = workerFarm(
  {
    autoStart: true,
    maxConcurrentCallsPerWorker: 1,
    maxConcurrentWorkers: threads,
    workerOptions: {execArgv: []},
  },
  fileURLToPath(import.meta.resolve('./workers/worker_farm.mts')),
  [method],
);

function callWorkerFarm() {
  return new Promise<void>((resolve, reject) => {
    farm[method]((error: unknown) => {
      if (error) {
        reject(error);
      } else {
        resolve();
      }
    });
  });
}

const suite = new Suite({reporter: chartReport});
suite.add('jest-worker', benchmarkOptions, async timer => {
  timer!.start();
  await Promise.all(
    Array.from({length: timer!.count}, () => jestWorker[method]()),
  );
  timer!.end(timer!.count);
});
suite.add('worker-farm', benchmarkOptions, async timer => {
  timer!.start();
  await Promise.all(Array.from({length: timer!.count}, callWorkerFarm));
  timer!.end(timer!.count);
});

try {
  await suite.run();
} finally {
  workerFarm.end(farm);
  await jestWorker.end();
}
