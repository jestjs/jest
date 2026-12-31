/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Measures what loading a module costs, for both CJS `require` and ESM
 * `import`. A generated binary tree of modules is loaded from a single test
 * file, `jest.resetModules()` between rounds so every round compiles and runs
 * every module again. Only the first round reads, resolves and transforms them:
 * the worker keeps the results. Every module also requires `node:path`, so the
 * core-module path is exercised too.
 *
 * `files` mode loads the same CJS tree once from each of that many test files
 * instead, all in one worker. The first test file reads, resolves and
 * transforms the modules. Each later one starts with a new `Runtime`, so it
 * makes the mock decisions again, and shares the module lookups and the
 * transformed code. The `modules` column adds up all test files, the first one
 * included.
 *
 * The other modes also run that many test files in one worker, except `mixed`:
 *
 * - `mapped`: modules that `require` the same modules through the last of many
 *   `moduleNameMapper` patterns, twice each.
 * - `mixed`: ES modules that all import one large CommonJS file from a package
 *   without a `type`. Loaded from one test file, with `jest.resetModules()`
 *   between rounds. Needs Node 24.9 or newer, and is skipped on older versions.
 * - `rejected`: a file that tries to `require` a large ES module, which fails
 *   without `--experimental-vm-modules`, and ignores the error. The `export` is
 *   at the end, as in the output of a bundler, so V8 parses the whole module
 *   before it fails.
 * - `vm-files`: very small test files with `--experimental-vm-modules`, for the
 *   modules that Jest loads for itself in each test file. `startup` runs no test
 *   files here, so `modules` also has what Jest loads once, for the first one.
 *
 * `transform: {}` keeps Babel out of the measurement.
 *
 * Needs `yarn build:js` first — this spawns the built CLI rather than reaching
 * into `src`, because a `Runtime` cannot be built without a config, an
 * environment and a haste map around it.
 *
 * To start the test, run:
 *   node packages/jest-runtime/__benchmarks__/test.mts
 *   node packages/jest-runtime/__benchmarks__/test.mts 30 cjs
 *   node packages/jest-runtime/__benchmarks__/test.mts 40 files
 *
 * The first argument is the number of rounds in `cjs`, `esm` and `mixed` mode,
 * and the number of test files in the others.
 *
 * A single number here means nothing: absolute timings move with the machine,
 * the Node version and whatever else is running. To compare two revisions,
 * swap `packages/jest-runtime/src` between them, and `packages/jest-resolve/src`
 * for `mapped`, and rebuild between measurements, alternating instead of
 * measuring each revision once, so drift lands on both sides. Read the
 * `modules` column, not `total` — `startup` is the same fixture loading no
 * modules, and it dominates a short run.
 *
 * Measured on an M-series laptop, Node v26.7.0, 30 rounds, alternating twice
 * against the per-require work removed in #16376, reading the `modules`
 * column:
 *
 *     CJS   1992 ms -> 1893 ms   and   2013 ms -> 1886 ms
 *     ESM   3031 ms -> 2937 ms   and   3018 ms -> 2962 ms
 *
 * about 5-6% of CJS module-loading time and 2-3% of ESM's. Re-runs of the same
 * pair minutes apart moved by more than that gap, which is why two
 * alternations are the minimum worth reporting.
 */

import * as assert from 'node:assert';
import * as os from 'node:os';
import * as path from 'node:path';
import fs from 'graceful-fs';
import {sampleJestWallTimes} from '../../../benchmarks/sampleJestWallTimes.mts';
import {formatSamples, median} from '../../../benchmarks/samples.mts';

const MODES = [
  'cjs',
  'esm',
  'files',
  'mapped',
  'mixed',
  'rejected',
  'vm-files',
] as const;
type Mode = (typeof MODES)[number];
type TreeMode = 'cjs' | 'esm' | 'files';

const VM_MODULES_MODES = new Set<Mode>(['esm', 'mixed', 'vm-files']);

const NODE_COUNT = 2047; // a complete binary tree, 11 deep
// Every module adds its index, and 1 for `path.sep.length`.
const TREE_SUM = (NODE_COUNT * (NODE_COUNT + 1)) / 2;

const PATTERN_COUNT = 22;
const MAPPED_IMPORTERS = 400;
const MAPPED_MODULES = 100;
const MAPPED_REPEATS = 2;

const MIXED_IMPORTERS = 100;
const MIXED_EXPORTS = 2000;

const REJECTED_FUNCTIONS = 10_000;

// `mixed` measures the synchronous ESM loader, which needs `hasAsyncGraph`.
// Every Node 24 release that Jest supports has it.
const canLoadEsmSync = Number.parseInt(process.versions.node, 10) >= 24;

const iterations = Number(process.argv[2] ?? 30);
const onlyMode = process.argv[3] as Mode | undefined;

assert.ok(
  Number.isSafeInteger(iterations) && iterations > 0,
  'The first argument must be a whole number above 0',
);
assert.ok(
  !onlyMode || MODES.includes(onlyMode),
  `Unknown mode "${onlyMode}", pass one of: ${MODES.join(', ')}`,
);

function writeTreeFixture(root: string, mode: TreeMode) {
  const extension = mode === 'esm' ? '.mjs' : '.js';
  fs.mkdirSync(path.join(root, 'modules'), {recursive: true});
  fs.mkdirSync(path.join(root, '__tests__'), {recursive: true});

  const manifest: Record<string, unknown> = {
    jest: {testEnvironment: 'node', testTimeout: 600_000, transform: {}},
    name: `jest-runtime-benchmark-${mode}`,
    private: true,
    version: '0.0.0',
  };
  if (mode === 'esm') {
    manifest.type = 'module';
  }
  fs.writeFileSync(
    path.join(root, 'package.json'),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );

  for (let index = 0; index < NODE_COUNT; index++) {
    const children = [2 * index + 1, 2 * index + 2].filter(
      child => child < NODE_COUNT,
    );
    const sum = children.map(child => ` + m${child}`).join('');
    const lines =
      mode === 'esm'
        ? [
            "import * as path from 'node:path';",
            ...children.map(
              child => `import m${child} from './m${child}.mjs';`,
            ),
            `export default ${index} + path.sep.length${sum};`,
          ]
        : [
            "const path = require('node:path');",
            ...children.map(
              child => `const m${child} = require('./m${child}.js');`,
            ),
            `module.exports = ${index} + path.sep.length${sum};`,
          ];
    fs.writeFileSync(
      path.join(root, 'modules', `m${index}${extension}`),
      `${lines.join('\n')}\n`,
    );
  }

  if (mode === 'files') {
    for (let file = 0; file < iterations; file++) {
      const test = [
        'const rounds = Number(process.env.BENCHMARK_ROUNDS);',
        "test('loads the tree', () => {",
        `  if (${file} < rounds) {`,
        `    expect(require('../modules/m0.js')).toBe(${TREE_SUM});`,
        '  }',
        '});',
      ];
      fs.writeFileSync(
        path.join(root, '__tests__', `benchmark${file}.test.js`),
        `${test.join('\n')}\n`,
      );
    }
    return;
  }

  const test =
    mode === 'esm'
      ? [
          "import {expect, jest, test} from '@jest/globals';",
          'const rounds = Number(process.env.BENCHMARK_ROUNDS);',
          "test('loads the tree', async () => {",
          '  for (let round = 0; round < rounds; round++) {',
          '    jest.resetModules();',
          "    const {default: root} = await import('../modules/m0.mjs');",
          `    expect(root).toBe(${TREE_SUM});`,
          '  }',
          '});',
        ]
      : [
          'const rounds = Number(process.env.BENCHMARK_ROUNDS);',
          "test('loads the tree', () => {",
          '  for (let round = 0; round < rounds; round++) {',
          '    jest.resetModules();',
          `    expect(require('../modules/m0.js')).toBe(${TREE_SUM});`,
          '  }',
          '});',
        ];
  fs.writeFileSync(
    path.join(root, '__tests__', `benchmark.test${extension}`),
    `${test.join('\n')}\n`,
  );
}

function writeFiles(root: string, files: Record<string, string>) {
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(root, name);
    fs.mkdirSync(path.dirname(file), {recursive: true});
    fs.writeFileSync(file, `${content}\n`);
  }
}

const range = (length: number) => Array.from({length}, (_, index) => index);

const sumBelow = (count: number) => (count * (count - 1)) / 2;

const packageJson = (mode: Mode, config: Record<string, unknown> = {}) =>
  JSON.stringify({
    jest: {
      testEnvironment: 'node',
      testTimeout: 600_000,
      transform: {},
      ...config,
    },
    name: `jest-runtime-benchmark-${mode}`,
    private: true,
    version: '0.0.0',
  });

function writeTestFiles(root: string, assertion: string) {
  for (const file of range(iterations)) {
    writeFiles(root, {
      [`__tests__/benchmark${file}.test.js`]: `
test('loads the modules', () => {
  if (${file} < Number(process.env.BENCHMARK_ROUNDS)) {
    ${assertion}
  }
});`,
    });
  }
}

function writeMappedFixture(root: string) {
  const unusedPatterns = range(PATTERN_COUNT - 1).map(index => [
    `^@unused${index}/(.*)$`,
    `<rootDir>/unused${index}/$1`,
  ]);
  writeFiles(root, {
    'index.js': `
let sum = 0;
for (let index = 0; index < ${MAPPED_IMPORTERS}; index++) {
  sum += require('./importers/i' + index + '.js');
}
module.exports = sum;`,
    'package.json': packageJson('mapped', {
      moduleNameMapper: Object.fromEntries([
        ...unusedPatterns,
        ['^@mapped/(.*)$', '<rootDir>/mapped/$1.js'],
      ]),
    }),
  });
  for (const index of range(MAPPED_MODULES)) {
    writeFiles(root, {[`mapped/m${index}.js`]: `module.exports = ${index};`});
  }
  for (const index of range(MAPPED_IMPORTERS)) {
    writeFiles(root, {
      [`importers/i${index}.js`]: `
let sum = 0;
for (let repeat = 0; repeat < ${MAPPED_REPEATS}; repeat++) {
  for (let index = 0; index < ${MAPPED_MODULES}; index++) {
    sum += require('@mapped/m' + index);
  }
}
module.exports = sum;`,
    });
  }
  const sum = MAPPED_IMPORTERS * MAPPED_REPEATS * sumBelow(MAPPED_MODULES);
  writeTestFiles(root, `expect(require('../index.js')).toBe(${sum});`);
}

function writeMixedFixture(root: string) {
  const importers = range(MIXED_IMPORTERS);
  writeFiles(root, {
    '__tests__/benchmark.test.mjs': `
import {expect, jest, test} from '@jest/globals';
test('loads the modules', async () => {
  for (let round = 0; round < Number(process.env.BENCHMARK_ROUNDS); round++) {
    jest.resetModules();
    const {default: sum} = await import('../index.mjs');
    expect(sum).toBe(${sumBelow(MIXED_IMPORTERS)});
  }
});`,
    'index.mjs': [
      ...importers.map(
        index => `import i${index} from './importers/i${index}.mjs';`,
      ),
      `export default ${importers.map(index => `i${index}`).join(' + ')};`,
    ].join('\n'),
    'package.json': packageJson('mixed'),
    'shared.js': range(MIXED_EXPORTS)
      .map(index => `exports.get${index} = function () { return ${index}; };`)
      .join('\n'),
  });
  for (const index of importers) {
    writeFiles(root, {
      [`importers/i${index}.mjs`]: `
import {get${index}} from '../shared.js';
export default get${index}();`,
    });
  }
}

function writeRejectedFixture(root: string) {
  writeFiles(root, {
    'esm-only/index.js': [
      ...range(REJECTED_FUNCTIONS).map(
        index => `function get${index}() { return ${index}; }`,
      ),
      'export {get0};',
    ].join('\n'),
    'esm-only/package.json': JSON.stringify({type: 'module'}),
    'optional.js': `
try {
  require('./esm-only/index.js');
} catch (error) {
  exports.code = error.code;
}`,
    'package.json': packageJson('rejected'),
  });
  writeTestFiles(
    root,
    "expect(require('../optional.js').code).toBe('ERR_REQUIRE_ESM');",
  );
}

function writeVmFilesFixture(root: string) {
  writeFiles(root, {
    'index.js': 'module.exports = 1;',
    // A test file that does nothing still loads Jest, so `startup` has none.
    'jest.config.js': `
const rounds = Number(process.env.BENCHMARK_ROUNDS);
module.exports = {
  passWithNoTests: rounds === 0,
  testEnvironment: 'node',
  testMatch: rounds === 0 ? ['**/none'] : ['**/__tests__/*.test.js'],
  transform: {},
};`,
    'package.json': JSON.stringify({private: true}),
  });
  writeTestFiles(root, "expect(require('../index.js')).toBe(1);");
}

function writeFixture(root: string, mode: Mode) {
  switch (mode) {
    case 'mapped':
      return writeMappedFixture(root);
    case 'mixed':
      return writeMixedFixture(root);
    case 'rejected':
      return writeRejectedFixture(root);
    case 'vm-files':
      return writeVmFilesFixture(root);
    default:
      return writeTreeFixture(root, mode);
  }
}

function timeRounds(cwd: string, mode: Mode, rounds: number) {
  return sampleJestWallTimes(cwd, {
    BENCHMARK_ROUNDS: String(rounds),
    // `JEST_JASMINE=1` in the shell makes Jest run `jest-jasmine2`.
    JEST_JASMINE: '',
    ...(VM_MODULES_MODES.has(mode) && {
      NODE_OPTIONS: '--experimental-vm-modules',
    }),
  });
}

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jest-runtime-benchmark-'));

try {
  for (const mode of MODES) {
    if (onlyMode && mode !== onlyMode) continue;
    if (mode === 'mixed' && !canLoadEsmSync) {
      console.log(`mixed  skipped: needs Node 24.9, not ${process.version}`);
      continue;
    }

    const cwd = path.join(root, mode);
    writeFixture(cwd, mode);

    const floor = median(timeRounds(cwd, mode, 0));
    const samples = timeRounds(cwd, mode, iterations);
    const total = median(samples);

    console.log(
      `${mode}  total ${total.toFixed(0)} ms   startup ${floor.toFixed(
        0,
      )} ms   modules ${(total - floor).toFixed(0)} ms   (samples ${formatSamples(
        samples,
      )})`,
    );
  }
} finally {
  fs.rmSync(root, {force: true, recursive: true});
}
