/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Measures whole runs of the `jest` command that have almost nothing to do, from
 * the start of the process until it exits:
 *
 *   many-projects  `--listTests` with 80 projects passed to `--projects`
 *   one-file       one trivial test file with `--runInBand`
 *   two-files      two trivial test files with `--maxWorkers=12`
 *   version        `--version`
 *
 * This spawns the built CLI, so run `yarn build:js` first. Every run starts with
 * an empty cache directory.
 *
 * To start the test, run:
 *   node packages/jest-cli/__benchmarks__/test.mts
 *   node packages/jest-cli/__benchmarks__/test.mts one-file
 *   node packages/jest-cli/__benchmarks__/test.mts 50 one-file
 *
 * The arguments are the number of runs per case and the case, both optional.
 *
 * `wall` is the time until the process exits, `cpu` is the CPU time of the
 * process and its workers. Workers that have nothing to do show most clearly in
 * `cpu` and in the number of processes. To compare two revisions, alternate
 * between the two builds a few times: the differences can be as small as 5 ms.
 */

import * as assert from 'node:assert';
import {spawnSync} from 'node:child_process';
import * as os from 'node:os';
import * as path from 'node:path';
import fs from 'graceful-fs';
import {formatSamples, median} from '../../../benchmarks/timeJest.mts';

type Case = {
  args: Array<string>;
  assertOutput: (stdout: string, stderr: string) => void;
  files: Record<string, string>;
  minimumProcesses: number;
};
type Sample = {cpu: number; processes: number; wall: number};

const DEFAULT_RUNS = 30;
const MAX_WORKERS = 12;
const PROJECTS = 80;

const JEST_BIN = path.resolve(import.meta.dirname, '../bin/jest.js');

const TEST_FILE = "test('passes', () => {});\n";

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

const createManifest = (name: string) =>
  JSON.stringify({jest: {transform: {}}, name});

const projectNames = Array.from(
  {length: PROJECTS},
  (_, index) => `project${index}`,
);

const CASES: Record<string, Case> = {
  'many-projects': {
    args: ['--listTests', '--runInBand', '--projects', ...projectNames],
    assertOutput: stdout =>
      assert.strictEqual(stdout.trim().split('\n').length, PROJECTS),
    files: Object.fromEntries(
      projectNames.flatMap(name => [
        [`${name}/package.json`, createManifest(name)],
        [`${name}/0.test.js`, TEST_FILE],
      ]),
    ),
    minimumProcesses: 1,
  },
  'one-file': {
    args: ['--runInBand'],
    assertOutput: (_stdout, stderr) =>
      assert.match(stderr, /^Tests: +1 passed, 1 total$/m),
    files: {'0.test.js': TEST_FILE},
    minimumProcesses: 1,
  },
  'two-files': {
    args: [`--maxWorkers=${MAX_WORKERS}`],
    assertOutput: (_stdout, stderr) =>
      assert.match(stderr, /^Tests: +2 passed, 2 total$/m),
    files: {'0.test.js': TEST_FILE, '1.test.js': TEST_FILE},
    minimumProcesses: 3,
  },
  version: {
    args: ['--version'],
    assertOutput: stdout => assert.match(stdout, /^\d\S*-dev\n$/),
    files: {},
    minimumProcesses: 1,
  },
};

const args = process.argv.slice(2);
const lastArg = args.at(-1);
const onlyCase =
  lastArg !== undefined && Object.hasOwn(CASES, lastArg)
    ? args.pop()
    : undefined;
const runs = Number(args[0] ?? DEFAULT_RUNS);

if (args.length > 1 || !Number.isSafeInteger(runs) || runs < 1) {
  throw new Error(
    `the arguments must be a number of runs, a case (${Object.keys(CASES).join(', ')}), or both in that order`,
  );
}

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jest-cli-benchmark-'));
const cacheDirectory = path.join(root, 'cache');
const cpuFile = path.join(root, 'cpu.txt');

const getProject = (name: string) => path.join(root, 'fixtures', name);

function writeProject(name: string, {files}: Case) {
  const projectFiles = {
    ...files,
    'package.json': createManifest(`jest-cli-benchmark-${name}`),
    'reportCpu.js': REPORT_CPU,
  };
  for (const [fileName, content] of Object.entries(projectFiles)) {
    const file = path.join(getProject(name), fileName);
    fs.mkdirSync(path.dirname(file), {recursive: true});
    fs.writeFileSync(file, content);
  }
}

function runJest(name: string, benchmarkCase: Case): Sample {
  // Jest also stores how long the tests took there, and runs tests that it knows
  // to be fast without workers.
  fs.rmSync(cacheDirectory, {force: true, recursive: true});
  fs.rmSync(cpuFile, {force: true});

  const start = performance.now();
  const {error, status, stderr, stdout} = spawnSync(
    process.execPath,
    [
      JEST_BIN,
      '--no-watchman',
      `--cacheDirectory=${cacheDirectory}`,
      ...benchmarkCase.args,
    ],
    {
      cwd: getProject(name),
      encoding: 'utf8',
      env: {
        ...process.env,
        BENCHMARK_CPU_FILE: cpuFile,
        FORCE_COLOR: '0',
        // `JEST_JASMINE=1` in the shell makes Jest run `jest-jasmine2`.
        JEST_JASMINE: '',
        // With a cache of compiled code, loading a module costs less.
        NODE_COMPILE_CACHE: '',
        NODE_OPTIONS: '--require ./reportCpu.js',
      },
    },
  );
  if (error) {
    throw error;
  }
  const wall = performance.now() - start;

  assert.strictEqual(status, 0, `${name} failed to run\n${stderr}`);
  benchmarkCase.assertOutput(stdout, stderr);

  const lines = fs.readFileSync(cpuFile, 'utf8').trim().split('\n');
  const cpuPerProcess = lines.filter(line => line !== 'started').map(Number);
  const processes = lines.length - cpuPerProcess.length;
  // A process that Jest kills does not report its CPU time.
  assert.strictEqual(
    cpuPerProcess.length,
    processes,
    `${cpuPerProcess.length} of ${processes} processes reported CPU time`,
  );
  assert.ok(
    processes >= benchmarkCase.minimumProcesses,
    `${name} started ${processes} processes, expected at least ${benchmarkCase.minimumProcesses}`,
  );

  return {
    cpu: cpuPerProcess.reduce((sum, cpu) => sum + cpu, 0),
    processes,
    wall,
  };
}

function report(name: string, samples: Array<Sample>) {
  const processes = new Set(samples.map(sample => sample.processes));
  console.log(`${name}: ${[...processes].join(' or ')} process(es)`);
  for (const key of ['wall', 'cpu'] as const) {
    const sorted = samples
      .map(sample => sample[key])
      .sort((left, right) => left - right);
    console.log(
      `  ${key.padEnd(4)}  median ${median(sorted).toFixed(1)} ms (${formatSamples(sorted)})`,
    );
  }
}

try {
  console.log(`${process.platform}, Node ${process.version}, ${runs} runs`);
  const cases = Object.entries(CASES).filter(
    ([name]) => onlyCase === undefined || name === onlyCase,
  );
  const samples = new Map<string, Array<Sample>>();
  for (const [name, benchmarkCase] of cases) {
    writeProject(name, benchmarkCase);
    // Warms up the OS file cache.
    runJest(name, benchmarkCase);
    samples.set(name, []);
  }
  // Taking turns spreads a slow moment of the machine over all cases.
  for (let run = 0; run < runs; run++) {
    for (const [name, benchmarkCase] of cases) {
      samples.get(name)!.push(runJest(name, benchmarkCase));
    }
  }
  for (const [name, caseSamples] of samples) {
    report(name, caseSamples);
  }
} finally {
  fs.rmSync(root, {force: true, recursive: true});
}
