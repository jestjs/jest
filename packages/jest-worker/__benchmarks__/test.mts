/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * `empty` and `loadTest` measure call throughput on workers that are already
 * running, and compare it with `worker-farm`.
 *
 * `stderr` measures the main thread while the child process of one task writes a
 * lot to stderr: it searches the output for out of memory errors, and forwards
 * it. The time has to grow in proportion to the number of chunks. The pipe joins
 * writes that follow each other closely, so the child does not write the output:
 * the benchmark emits each chunk on the stderr stream of a real child process.
 * Each run includes one round trip to the child, to start and end the task.
 *
 * To start the test, build the repo and run:
 *   node --allow-natives-syntax packages/jest-worker/__benchmarks__/test.mts empty
 *   node --allow-natives-syntax packages/jest-worker/__benchmarks__/test.mts loadTest
 *   node --allow-natives-syntax packages/jest-worker/__benchmarks__/test.mts stderr
 */

import * as assert from 'node:assert';
import {fileURLToPath} from 'node:url';
import {Suite, chartReport} from 'bench-node';
import workerFarm from 'worker-farm';
import {Worker} from 'jest-worker';
import {createTableReporter} from '../../../benchmarks/createTableReporter.mts';
import {getMean} from '../../../benchmarks/getMean.mts';
import {reportResult} from '../../../benchmarks/reportResult.mts';

const jestWorkerPath = fileURLToPath(
  import.meta.resolve('./workers/jest_worker.mts'),
);

async function benchmarkCalls(method: 'empty' | 'loadTest') {
  const threads = 6;
  // Long samples, so that each one sends thousands of calls.
  const benchmarkOptions = {maxTime: 5, minTime: 0.5};

  const jestWorker = new Worker(jestWorkerPath, {
    exposedMethods: [method],
    forkOptions: {execArgv: []},
    numWorkers: threads,
  }) as Worker & Record<typeof method, () => Promise<unknown>>;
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
    const [jestWorkerResult] = await suite.run();
    reportResult({
      name: `${method}: per call`,
      unit: 'µs',
      value: getMean(jestWorkerResult) / 1e3,
    });
  } finally {
    workerFarm.end(farm);
    await jestWorker.end();
  }
}

async function benchmarkStderr() {
  const worker = new Worker(jestWorkerPath, {
    exposedMethods: ['empty'],
    forkOptions: {execArgv: []},
    numWorkers: 1,
  }) as Worker & {empty: () => Promise<void>};
  let forwardedBytes = 0;
  worker.getStderr().on('data', (data: Buffer) => {
    forwardedBytes += data.length;
  });
  const [childProcessWorker] = worker['_workerPool'].getWorkers();
  const childStderr = childProcessWorker._child.stderr;

  const chunk = Buffer.from(
    `${'console.error: a line of log output. '.repeat(6).slice(0, 199)}\n`,
  );

  async function runTask(chunkCount: number) {
    forwardedBytes = 0;
    const task = worker.empty();
    for (let i = 0; i < chunkCount; i++) {
      childStderr.emit('data', chunk);
    }
    await task;
    // The child can add output of its own, such as a warning from Node.
    assert.ok(forwardedBytes >= chunkCount * chunk.length);
  }

  try {
    // The first task also waits for the child to start.
    await runTask(0);

    const suite = new Suite({reporter: createTableReporter('ms')});
    for (const chunkCount of [500, 2000]) {
      suite.add(`${chunkCount} chunks of ${chunk.length} bytes`, async () => {
        await runTask(chunkCount);
      });
    }
    await suite.run();

    // Proves that the worker searched the chunks: only then does it shut down.
    assert.strictEqual(childProcessWorker.state, 'ok');
    childStderr.emit('data', Buffer.from('heap out of '));
    childStderr.emit('data', Buffer.from('memory'));
    assert.strictEqual(childProcessWorker.state, 'shut-down');
  } finally {
    await worker.end();
  }
}

const method = process.argv[2];
if (method === 'stderr') {
  await benchmarkStderr();
} else {
  assert.ok(
    method === 'empty' || method === 'loadTest',
    'Pass a case: empty, loadTest or stderr',
  );
  await benchmarkCalls(method);
}
