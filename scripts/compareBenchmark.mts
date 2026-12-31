/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Compares a benchmark between a base revision and this checkout, with the
 * uncommitted changes in it, and prints a Markdown table:
 *
 *   yarn compare-benchmark --base upstream/main jest-circus 10000 flat
 *   yarn compare-benchmark --base upstream/main expect/sandbox toBe
 *
 * Everything after the package goes to its benchmark. `expect/sandbox` runs
 * `sandbox.mts` in place of `test.mts`. The table goes to stdout, and everything
 * else to stderr.
 */

import * as os from 'node:os';
import * as path from 'node:path';
import {parseArgs} from 'node:util';
import {compareBenchmarks} from 'bench-node';
import execa from 'execa';
import fs from 'graceful-fs';
import type {Result} from '../benchmarks/reportResult.mts';

type Benchmark = {
  args: Array<string>;
  /** Relative to the root of the repository. */
  file: string;
  name: string;
};

type Side = {
  directory: string;
  label: string;
  /** The results of each round. */
  rounds: Array<Array<Result>>;
};

const USAGE =
  'Usage: yarn compare-benchmark --base <revision> [--rounds <number>] <package>[/<file>] [benchmark arguments]';
// With an even number, each side goes first equally often.
const DEFAULT_ROUNDS = '6';
const TEMPORARY_DIRECTORY_PREFIX = 'jest-compare-benchmark-';

const rootDirectory = path.resolve(import.meta.dirname, '..');

let runningProcess: execa.ExecaChildProcess | undefined;
let stopSignal: NodeJS.Signals | undefined;

for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
  // The process has to stay alive to remove the worktree.
  process.on(signal, () => {
    stopSignal = signal;
    runningProcess?.kill();
  });
}

async function run(
  file: string,
  args: Array<string>,
  options: execa.Options = {},
) {
  if (stopSignal) {
    throw new Error(`Stopped by ${stopSignal}`);
  }
  runningProcess = execa(file, args, {
    cwd: rootDirectory,
    stdin: 'ignore',
    ...options,
  });
  return runningProcess;
}

const runVisibly = (args: Array<string>, cwd: string) =>
  run('yarn', args, {cwd, stderr: 'inherit', stdout: process.stderr});

function parseArguments() {
  const options = {
    base: {type: 'string'},
    rounds: {default: DEFAULT_ROUNDS, type: 'string'},
  } as const;
  const args = process.argv.slice(2);
  const benchmark = parseArgs({
    allowPositionals: true,
    args,
    options,
    strict: false,
    tokens: true,
  }).tokens.find(token => token.kind === 'positional');
  const {values} = parseArgs({args: args.slice(0, benchmark?.index), options});
  const rounds = Number(values.rounds);

  if (!benchmark || !values.base) {
    throw new Error(USAGE);
  }
  // One value per side has no variance to compare the difference with.
  if (!Number.isSafeInteger(rounds) || rounds < 2) {
    throw new Error(`--rounds must be a whole number above 1\n${USAGE}`);
  }

  return {
    base: values.base,
    benchmark: {
      args: args.slice(benchmark.index + 1),
      file: findBenchmarkFile(benchmark.value),
      name: benchmark.value,
    },
    rounds,
  };
}

function findBenchmarkFile(name: string) {
  const benchmarks = fs
    .globSync('packages/*/__benchmarks__/*.mts', {cwd: rootDirectory})
    .map(file => {
      const {dir, name: fileName} = path.parse(file);
      const packageName = path.basename(path.dirname(dir));
      return {
        file,
        name: fileName === 'test' ? packageName : `${packageName}/${fileName}`,
      };
    });
  const match = benchmarks.find(benchmark => benchmark.name === name);
  if (!match) {
    const names = benchmarks.map(benchmark => benchmark.name).sort();
    throw new Error(
      `There is no benchmark "${name}", pass one of: ${names.join(', ')}`,
    );
  }
  return match.file;
}

async function resolveCommit(revision: string) {
  // With `^0`, a tag resolves to its commit.
  const {failed, stdout} = await run(
    'git',
    ['rev-parse', '--verify', '--quiet', '--short', `${revision}^0`],
    {reject: false},
  );
  if (failed) {
    throw new Error(`"${revision}" is not a commit in this repository`);
  }
  return stdout;
}

async function warnAboutLeftoverWorktrees() {
  const {stdout} = await run('git', ['worktree', 'list', '--porcelain']);
  const leftovers = stdout
    .split('\n')
    .filter(
      line =>
        line.startsWith('worktree ') &&
        line.includes(TEMPORARY_DIRECTORY_PREFIX),
    )
    .map(line => line.slice('worktree '.length));
  for (const leftover of leftovers) {
    console.error(
      `Another comparison is running, or was killed. If it was killed, run: git worktree remove --force "${leftover}"`,
    );
  }
}

function copyBenchmark(benchmarkFile: string, baseDirectory: string) {
  for (const directory of ['benchmarks', path.dirname(benchmarkFile)]) {
    fs.cpSync(
      path.join(rootDirectory, directory),
      path.join(baseDirectory, directory),
      {
        filter: source => path.basename(source) !== 'node_modules',
        recursive: true,
      },
    );
  }
}

function readResults(resultsFile: string) {
  const results: Array<Result> = fs.existsSync(resultsFile)
    ? fs
        .readFileSync(resultsFile, 'utf8')
        .trim()
        .split('\n')
        .map(line => JSON.parse(line))
    : [];
  if (results.length === 0) {
    throw new Error('The benchmark did not call `reportResult`');
  }
  const names = new Set<string>();
  for (const {name, value} of results) {
    if (names.has(name)) {
      throw new Error(`The benchmark reported "${name}" twice in one run`);
    }
    // `JSON.stringify` writes `NaN` and `Infinity` as `null`.
    if (value === null) {
      throw new Error(`The benchmark did not report a number for "${name}"`);
    }
    names.add(name);
  }
  return results;
}

async function runBenchmark(
  {args, file}: Benchmark,
  {directory, label}: Side,
  temporaryDirectory: string,
) {
  const resultsFile = path.join(temporaryDirectory, 'results.jsonl');
  // A benchmark that is stopped leaves its files here, not in the system's folder.
  const benchmarkTemporaryDirectory = path.join(temporaryDirectory, 'tmp');
  fs.rmSync(resultsFile, {force: true});
  fs.mkdirSync(benchmarkTemporaryDirectory, {recursive: true});

  const {all, failed} = await run(
    process.execPath,
    ['--allow-natives-syntax', file, ...args],
    {
      all: true,
      cwd: directory,
      env: {
        BENCHMARK_RESULTS_FILE: resultsFile,
        // The output is not a terminal, and colors are part of the cost there.
        FORCE_COLOR: '1',
        TEMP: benchmarkTemporaryDirectory,
        TMP: benchmarkTemporaryDirectory,
        TMPDIR: benchmarkTemporaryDirectory,
      },
      reject: false,
    },
  );
  if (failed) {
    throw new Error(`The benchmark failed on ${label}\n${all}`);
  }
  return readResults(resultsFile);
}

const getMean = (values: Array<number>) =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

const formatValue = (value: number, unit: string) =>
  `${Number(value.toPrecision(4))} ${unit}`;

function getChange(baseMean: number, checkoutMean: number) {
  // The difference of two noisy times can be zero or negative.
  if (baseMean <= 0) {
    return '-';
  }
  const percent = ((checkoutMean - baseMean) / baseMean) * 100;
  return `${percent > 0 ? '+' : ''}${percent.toFixed(1)}%`;
}

const isInEveryRound = (name: string, {rounds}: Side) =>
  rounds.every(results => results.some(result => result.name === name));

function createRow(
  name: string,
  base: Side,
  checkout: Side,
  significanceLevel: number,
) {
  const [baseResults, checkoutResults] = [base, checkout].map(({rounds}) =>
    rounds.flat().filter(result => result.name === name),
  );
  const {unit} = [...checkoutResults, ...baseResults][0];
  const [baseValues, checkoutValues] = [baseResults, checkoutResults].map(
    results => results.map(result => result.value),
  );
  const [baseCell, checkoutCell] = [baseValues, checkoutValues].map(values =>
    values.length === 0 ? '-' : formatValue(getMean(values), unit),
  );
  if (!isInEveryRound(name, base) || !isInEveryRound(name, checkout)) {
    const counts = `in ${baseValues.length} base and ${checkoutValues.length} branch rounds`;
    return [name, baseCell, checkoutCell, '-', '-', `only ${counts}`];
  }

  const {pValue, significant} = compareBenchmarks(
    baseValues,
    checkoutValues,
    significanceLevel,
  );
  return [
    name,
    baseCell,
    checkoutCell,
    getChange(getMean(baseValues), getMean(checkoutValues)),
    pValue < 0.001 ? '<0.001' : pValue.toFixed(3),
    significant ? 'yes' : 'no',
  ];
}

function printTable(base: Side, checkout: Side) {
  const names = new Set(
    [...checkout.rounds, ...base.rounds].flat().map(result => result.name),
  );
  const comparedNames = [...names].filter(
    name => isInEveryRound(name, base) && isInEveryRound(name, checkout),
  );
  // Each p-value is another chance of a false difference, so more of them need
  // a stricter level.
  const significanceLevel = 0.05 / Math.max(comparedNames.length, 1);
  console.log(
    `| case | base | this branch | change | p-value | significant (p < ${Number(significanceLevel.toPrecision(2))}) |`,
  );
  console.log('| :--- | ---: | ---: | ---: | ---: | :--- |');
  for (const name of names) {
    console.log(
      `| ${createRow(name, base, checkout, significanceLevel).join(' | ')} |`,
    );
  }
  console.log(
    '\n`no` means that these rounds do not show a difference. There can still be one.',
  );
}

async function compare(
  {base: baseRevision, benchmark, rounds}: ReturnType<typeof parseArguments>,
  baseCommit: string,
  temporaryDirectory: string,
) {
  const base: Side = {
    directory: path.join(temporaryDirectory, 'base'),
    label: `the base revision ${baseCommit}`,
    rounds: [],
  };
  const checkout: Side = {
    directory: rootDirectory,
    label: 'this checkout',
    rounds: [],
  };

  // First, because this install fails if `yarn.lock` is not up to date.
  console.error(`Installing and building ${checkout.label}`);
  await runVisibly(['install', '--immutable'], checkout.directory);
  await runVisibly(['build:js'], checkout.directory);

  console.error(`Installing and building ${base.label}`);
  await run('git', ['worktree', 'add', '--detach', base.directory, baseCommit]);
  await runVisibly(['install', '--immutable'], base.directory);
  await runVisibly(['build:js'], base.directory);
  copyBenchmark(benchmark.file, base.directory);

  for (let round = 1; round <= rounds; round++) {
    // The second side of a round often runs on a warmer machine.
    const sides = round % 2 === 1 ? [base, checkout] : [checkout, base];
    for (const side of sides) {
      console.error(`Round ${round} of ${rounds}: ${side.label}`);
      side.rounds.push(await runBenchmark(benchmark, side, temporaryDirectory));
    }
  }

  console.log(
    `\`${[benchmark.name, ...benchmark.args].join(' ')}\`, ${rounds} rounds, Node ${process.version}, ${process.platform} ${process.arch}, base ${baseCommit} (\`${baseRevision}\`)\n`,
  );
  printTable(base, checkout);
}

async function removeWorktree(temporaryDirectory: string) {
  // A second Ctrl+C can stop `git`, but not `rmSync`, so `git` only has to
  // remove the entry of a folder that is already gone.
  try {
    fs.rmSync(temporaryDirectory, {
      force: true,
      maxRetries: 5,
      recursive: true,
    });
  } catch (error) {
    // Throwing here would hide the error of the comparison.
    console.error(
      `Could not remove the temporary worktree. Delete "${temporaryDirectory}" and run: git worktree prune\n${error}`,
    );
    process.exitCode = 1;
  }
  await execa(
    'git',
    ['worktree', 'remove', '--force', path.join(temporaryDirectory, 'base')],
    {cwd: rootDirectory, reject: false},
  );
}

try {
  const options = parseArguments();
  const baseCommit = await resolveCommit(options.base);
  await warnAboutLeftoverWorktrees();
  const temporaryDirectory = fs.realpathSync.native(
    fs.mkdtempSync(path.join(os.tmpdir(), TEMPORARY_DIRECTORY_PREFIX)),
  );
  try {
    await compare(options, baseCommit, temporaryDirectory);
  } finally {
    console.error('Removing the temporary worktree');
    await removeWorktree(temporaryDirectory);
  }
} catch (error) {
  console.error(
    stopSignal
      ? `Stopped by ${stopSignal}`
      : error instanceof Error
        ? error.message
        : error,
  );
  process.exitCode = 1;
}
