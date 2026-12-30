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
 * The first argument is the number of rounds, or of test files in `files` mode.
 *
 * A single number here means nothing: absolute timings move with the machine,
 * the Node version and whatever else is running. To compare two revisions,
 * swap `packages/jest-runtime/src` between them and rebuild between
 * measurements, alternating instead of measuring each revision once, so drift
 * lands on both sides. Read the `modules` column, not `total` — `startup` is
 * the same fixture loading no modules, and it dominates a short run.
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
import {median, timeJest} from '../../../benchmarks/timeJest.mts';

const MODES = ['cjs', 'esm', 'files'] as const;
type Mode = (typeof MODES)[number];

const NODE_COUNT = 2047; // a complete binary tree, 11 deep
// Every module adds its index, and 1 for `path.sep.length`.
const TREE_SUM = (NODE_COUNT * (NODE_COUNT + 1)) / 2;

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

function writeFixture(root: string, mode: Mode) {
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

function timeRounds(cwd: string, mode: Mode, rounds: number) {
  return timeJest(cwd, {
    BENCHMARK_ROUNDS: String(rounds),
    ...(mode === 'esm' && {NODE_OPTIONS: '--experimental-vm-modules'}),
  });
}

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jest-runtime-benchmark-'));

try {
  for (const mode of MODES) {
    if (onlyMode && mode !== onlyMode) continue;

    const cwd = path.join(root, mode);
    writeFixture(cwd, mode);

    const floor = median(timeRounds(cwd, mode, 0));
    const samples = timeRounds(cwd, mode, iterations);
    const total = median(samples);

    console.log(
      `${mode}  total ${total.toFixed(0)} ms   startup ${floor.toFixed(
        0,
      )} ms   modules ${(total - floor).toFixed(0)} ms   (samples ${samples
        .map(sample => sample.toFixed(0))
        .join(' ')})`,
    );
  }
} finally {
  fs.rmSync(root, {force: true, recursive: true});
}
