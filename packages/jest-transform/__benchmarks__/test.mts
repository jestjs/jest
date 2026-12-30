/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Measures what transforms and the transform cache cost a Jest run. `cold`
 * starts with an empty cache directory, `warm` repeats that run and reads the
 * entries it wrote. There are two scenarios:
 *
 * - `barrel`: one test file imports one value from a module that re-exports
 *   thousands of others, all of which `babel-jest` transforms. The stacks of
 *   these transforms go through the barrel file.
 * - `cache`: every worker loads the same modules at the same time. The
 *   transformer returns its input and a source map, so most of the cost is in
 *   reading and writing cache entries.
 *
 * This runs the built CLI, because some costs only exist there: a test run
 * raises `Error.stackTraceLimit`, and the workers compete for the cache.
 *
 * To start the test, build the repo and run:
 *   node packages/jest-transform/__benchmarks__/test.mts
 *   node packages/jest-transform/__benchmarks__/test.mts 10000 barrel
 *   node packages/jest-transform/__benchmarks__/test.mts 3000 cache 4
 *
 * The arguments are the number of modules, the scenario, and the number of
 * workers in `cache`.
 *
 * Read the `modules` numbers: the total minus a run of the same project that
 * loads no modules. They still include resolving and compiling the modules. To
 * compare two revisions, alternate between them and rebuild each time. The cost
 * of the cache depends on the operating system and the file system, so name
 * both when you report numbers.
 */

import * as assert from 'node:assert';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import * as os from 'node:os';
import * as path from 'node:path';
import fs from 'graceful-fs';

type Sample = {cpu: number; wall: number};
type Scenario = {
  files: Record<string, string>;
  transform: unknown;
  workers: number;
};

const ROUNDS = 5;

const moduleCount = Number(process.argv[2] ?? 3000);
const onlyScenario = process.argv[3];
const workerCount = Number(
  process.argv[4] ?? Math.max(os.availableParallelism() - 1, 1),
);

const scenarios = {barrel: barrelScenario, cache: cacheScenario};

assert.ok(moduleCount > 0, 'Pass a positive number of modules');
assert.ok(workerCount > 0, 'Pass a positive number of workers');
assert.ok(
  onlyScenario === undefined || Object.hasOwn(scenarios, onlyScenario),
  `Pass one of these scenarios: ${Object.keys(scenarios).join(', ')}`,
);

const require = createRequire(import.meta.url);
const packages = path.resolve(import.meta.dirname, '../..');
const jestBin = path.join(packages, 'jest-cli/bin/jest.js');

const root = fs.mkdtempSync(
  path.join(os.tmpdir(), 'jest-transform-benchmark-'),
);
const cacheDirectory = path.join(root, 'cache');
const cpuFile = path.join(root, 'cpu.txt');

function barrelScenario(): Scenario {
  const names = Array.from({length: moduleCount}, (_, index) => `Icon${index}`);
  const icons = names.map(name => [
    `icons/${name}.js`,
    `import createIcon from './createIcon';\nexport default createIcon('M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6z', '${name}');\n`,
  ]);

  return {
    files: {
      ...Object.fromEntries(icons),
      'barrel.test.js': `
test('imports', () => {
  if (process.env.BENCHMARK_LOAD) {
    expect(require('./icons').Icon0.name).toBe('Icon0');
  }
});
`,
      'icons/createIcon.js': 'export default (path, name) => ({name, path});\n',
      'icons/index.js': names
        .map(name => `export {default as ${name}} from './${name}';\n`)
        .join(''),
    },
    transform: [
      path.join(packages, 'babel-jest'),
      {
        babelrc: false,
        configFile: false,
        plugins: [require.resolve('@babel/plugin-transform-modules-commonjs')],
      },
    ],
    workers: 1,
  };
}

function cacheScenario(): Scenario {
  const functions = Array.from(
    {length: 25},
    (_, index) =>
      `exports.function${index} = value => [value, 'some text to fill the line'];\n`,
  ).join('');
  const modules = Array.from({length: moduleCount}, (_, index) => [
    `modules/m${index}.js`,
    `exports.index = ${index};\n${functions}`,
  ]);
  const testFile = `
test('loads the modules', () => {
  const count = process.env.BENCHMARK_LOAD ? ${moduleCount} : 0;
  for (let index = 0; index < count; index++) {
    expect(require('./modules/m' + index).index).toBe(index);
  }
});
`;
  const testFiles = Array.from({length: workerCount}, (_, index) => [
    `${index}.test.js`,
    testFile,
  ]);

  return {
    files: {
      ...Object.fromEntries(modules),
      ...Object.fromEntries(testFiles),
      'transformer.js': `
module.exports = {
  process(sourceText, sourcePath) {
    if (process.env.BENCHMARK_WARM) {
      throw new Error(sourcePath + ' was not read from the cache');
    }
    return {
      code: sourceText,
      map: {
        mappings: 'AAAA' + ';AACA'.repeat(sourceText.split('\\n').length - 1),
        names: [],
        sources: [sourcePath],
        sourcesContent: [sourceText],
        version: 3,
      },
    };
  },
};
`,
    },
    transform: './transformer.js',
    workers: workerCount,
  };
}

function writeProject(project: string, {files, transform}: Scenario) {
  const config = {
    cacheDirectory,
    testEnvironment: 'node',
    testSequencer: './sequencer.js',
    testTimeout: 600_000,
    transform: {'\\.js$': transform},
    watchman: false,
  };
  const projectFiles = {
    ...files,
    'package.json': JSON.stringify({
      jest: config,
      name: 'jest-transform-benchmark',
    }),
    'reportCpu.js': `
process.on('exit', () => {
  const {system, user} = process.cpuUsage();
  require('fs').appendFileSync(
    process.env.BENCHMARK_CPU_FILE,
    (system + user) / 1000 + '\\n',
  );
});
`,
    // Jest leaves out the workers when it knows from an earlier run that the
    // tests are fast. This sequencer stores no durations.
    'sequencer.js': `
module.exports = class {
  cacheResults() {}
  sort(tests) {
    return tests;
  }
};
`,
  };
  for (const [name, content] of Object.entries(projectFiles)) {
    const file = path.join(project, name);
    fs.mkdirSync(path.dirname(file), {recursive: true});
    fs.writeFileSync(file, content);
  }
}

function runJest(
  project: string,
  workers: number,
  {load, warm}: {load: boolean; warm: boolean},
): Sample {
  fs.rmSync(cpuFile, {force: true});

  const start = performance.now();
  const result = spawnSync(
    process.execPath,
    [jestBin, `--maxWorkers=${workers}`],
    {
      cwd: project,
      env: {
        ...process.env,
        BENCHMARK_CPU_FILE: cpuFile,
        BENCHMARK_LOAD: load ? 'true' : '',
        BENCHMARK_WARM: warm ? 'true' : '',
        NODE_OPTIONS: '--require ./reportCpu.js',
      },
    },
  );
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    throw new Error(`the fixture failed to run\n${result.stderr}`);
  }
  const wall = performance.now() - start;

  const cpuPerProcess = fs
    .readFileSync(cpuFile, 'utf8')
    .trim()
    .split('\n')
    .map(Number);
  // With one worker, Jest runs the tests in its own process.
  const processCount = workers === 1 ? 1 : workers + 1;
  assert.ok(
    cpuPerProcess.length >= processCount,
    `${cpuPerProcess.length} of ${processCount} processes reported CPU time`,
  );

  return {cpu: cpuPerProcess.reduce((sum, cpu) => sum + cpu, 0), wall};
}

function median(values: Array<number>) {
  return values.toSorted((left, right) => left - right)[
    Math.floor(values.length / 2)
  ];
}

function report(name: string, startup: Array<Sample>, runs: Array<Sample>) {
  for (const key of ['wall', 'cpu'] as const) {
    const samples = runs.map(sample => sample[key]);
    const total = median(samples);
    const modules = total - median(startup.map(sample => sample[key]));
    console.log(
      `${name} ${key.padEnd(4)}  modules ${modules.toFixed(
        0,
      )} ms   total ${total.toFixed(0)} ms   (samples ${samples
        .map(sample => sample.toFixed(0))
        .join(' ')})`,
    );
  }
}

function reportCacheSize() {
  const sizes = fs
    .readdirSync(cacheDirectory, {recursive: true, withFileTypes: true})
    .filter(entry => entry.isFile())
    .map(entry => fs.statSync(path.join(entry.parentPath, entry.name)).size);
  const megabytes = sizes.reduce((sum, size) => sum + size, 0) / 1e6;
  console.log(
    `cache directory  ${megabytes.toFixed(1)} MB in ${sizes.length} files`,
  );
}

function clearCache() {
  fs.rmSync(cacheDirectory, {force: true, recursive: true});
}

function measure(name: string, scenario: Scenario) {
  const {workers} = scenario;
  const project = path.join(root, 'projects', name);
  writeProject(project, scenario);

  function runRound() {
    clearCache();
    const coldStartup = runJest(project, workers, {load: false, warm: false});
    const warmStartup = runJest(project, workers, {load: false, warm: true});
    clearCache();
    const cold = runJest(project, workers, {load: true, warm: false});
    const warm = runJest(project, workers, {load: true, warm: true});
    return {cold, coldStartup, warm, warmStartup};
  }

  // Warms up the OS file cache.
  runRound();
  const rounds = Array.from({length: ROUNDS}, runRound);

  console.log(`${name}: ${moduleCount} modules, ${workers} worker(s)`);
  report(
    'cold',
    rounds.map(round => round.coldStartup),
    rounds.map(round => round.cold),
  );
  report(
    'warm',
    rounds.map(round => round.warmStartup),
    rounds.map(round => round.warm),
  );
  reportCacheSize();
}

try {
  console.log(`${process.platform}, Node ${process.version}`);
  for (const [name, createScenario] of Object.entries(scenarios)) {
    if (onlyScenario === undefined || name === onlyScenario) {
      measure(name, createScenario());
    }
  }
} finally {
  fs.rmSync(root, {force: true, recursive: true});
}
