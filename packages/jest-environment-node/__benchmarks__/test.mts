/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Measures the cleanup of a large value that a test file leaves on
 * `globalThis`. At teardown, the environment handles the properties of such a
 * value one by one, except for the elements of an array. Every case is one
 * generated test file:
 *
 *   array   an array of numbers
 *   record  an object with string keys, where each value is a small object. The
 *           cleanup handles only the properties of the outer object
 *
 * Each case runs with every mode of `testEnvironmentOptions.globalsCleanup`:
 * `off` skips the properties, `soft` replaces each one with a getter and a
 * setter but leaves arrays as they are, and `on` deletes them.
 *
 * This spawns the built CLI, so run `yarn build:js` first.
 *
 * To start the test, run:
 *   node packages/jest-environment-node/__benchmarks__/test.mts
 *   node packages/jest-environment-node/__benchmarks__/test.mts array
 *   node packages/jest-environment-node/__benchmarks__/test.mts 5000000 array
 *
 * The arguments are the number of properties and the case, both optional.
 * Without a number, a case runs with 200,000 and with 1,000,000 properties: if
 * `per property` is clearly higher at the larger size, a cost grows faster than
 * the number of properties. `cleanup` is `total` minus the `total` of `off`,
 * which creates the same value. It includes the garbage collection that the
 * cleanup causes, and a small fixed cost, because `off` also skips the
 * protection of Node's own globals. To compare two revisions, use
 * `yarn compare-benchmark`.
 */

import * as os from 'node:os';
import * as path from 'node:path';
import fs from 'graceful-fs';
import {reportResult} from '../../../benchmarks/reportResult.mts';
import {sampleJestWallTimes} from '../../../benchmarks/sampleJestWallTimes.mts';
import {formatSamples, median} from '../../../benchmarks/samples.mts';

const DEFAULT_PROPERTY_COUNTS = [200_000, 1_000_000];

// `off` is the baseline of the other modes, so it runs first.
const MODES = ['off', 'soft', 'on'] as const;
type Mode = (typeof MODES)[number];

const CASES = {
  array: `
globalThis.ballast = new Array(propertyCount).fill(1.5);
globalThis.ballastKeys = ['0', String(propertyCount - 1)];
`,
  record: `
globalThis.ballast = {};
for (let index = 0; index < propertyCount; index++) {
  globalThis.ballast['key' + index] = {id: index};
}
globalThis.ballastKeys = ['key0', 'key' + (propertyCount - 1)];
`,
};

// An error from `teardown` fails the test file.
const CHECKING_ENVIRONMENT = `
const assert = require('node:assert');
const {TestEnvironment} = require(${JSON.stringify(
  path.resolve(import.meta.dirname, '..'),
)});

const STATE_AFTER_CLEANUP = {off: 'value', on: 'deleted', soft: 'accessor'};

function getState(object, key) {
  const descriptor = Reflect.getOwnPropertyDescriptor(object, key);
  if (!descriptor) return 'deleted';
  return descriptor.get ? 'accessor' : 'value';
}

module.exports = class CheckingEnvironment extends TestEnvironment {
  constructor(config, context) {
    super(config, context);
    this.mode = config.projectConfig.testEnvironmentOptions.globalsCleanup;
  }

  async teardown() {
    const {ballast} = this.global;
    const [firstKey, lastKey] = this.global.ballastKeys;
    const getStates = () => [getState(ballast, firstKey), getState(ballast, lastKey)];

    assert.deepStrictEqual(getStates(), ['value', 'value']);
    await super.teardown();
    const isSkipped = this.mode === 'soft' && Array.isArray(ballast);
    const expected = isSkipped ? 'value' : STATE_AFTER_CLEANUP[this.mode];
    assert.deepStrictEqual(getStates(), [expected, expected]);
  }
};
`;

function writeFixture(
  cwd: string,
  name: string,
  mode: Mode,
  ballastSource: string,
) {
  fs.mkdirSync(path.join(cwd, '__tests__'), {recursive: true});

  const manifest = {
    jest: {
      testEnvironment: '<rootDir>/checkingEnvironment.js',
      testEnvironmentOptions: {globalsCleanup: mode},
      transform: {},
    },
    name: `jest-environment-node-benchmark-${name}-${mode}`,
    private: true,
    version: '0.0.0',
  };
  fs.writeFileSync(
    path.join(cwd, 'package.json'),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );
  fs.writeFileSync(
    path.join(cwd, 'checkingEnvironment.js'),
    CHECKING_ENVIRONMENT,
  );
  fs.writeFileSync(
    path.join(cwd, '__tests__', 'benchmark.test.js'),
    [
      'const propertyCount = Number(process.env.BENCHMARK_PROPERTIES);',
      ballastSource,
      "test('leaves a value on the global object', () => {});",
      '',
    ].join('\n'),
  );
}

const args = process.argv.slice(2);
const lastArg = args.at(-1);
const onlyCase =
  lastArg !== undefined && Object.hasOwn(CASES, lastArg)
    ? args.pop()
    : undefined;
const propertyCounts =
  args.length === 0 ? DEFAULT_PROPERTY_COUNTS : args.map(Number);

if (
  args.length > 1 ||
  propertyCounts.some(count => !Number.isSafeInteger(count) || count <= 0)
) {
  throw new Error(
    `the arguments must be a number of properties above 0, a case (${Object.keys(CASES).join(', ')}), or both in that order`,
  );
}

const root = fs.mkdtempSync(
  path.join(os.tmpdir(), 'jest-environment-node-benchmark-'),
);

try {
  console.log(
    '| case | properties | mode | total ms | cleanup ms | per property µs | total samples |',
  );
  console.log('| :--- | ---: | :--- | ---: | ---: | ---: | :--- |');

  for (const [name, ballastSource] of Object.entries(CASES)) {
    if (onlyCase !== undefined && name !== onlyCase) continue;

    for (const propertyCount of propertyCounts) {
      let baseline = 0;

      for (const mode of MODES) {
        const cwd = path.join(root, `${name}-${mode}`);
        writeFixture(cwd, name, mode, ballastSource);

        const samples = sampleJestWallTimes(cwd, {
          BENCHMARK_PROPERTIES: String(propertyCount),
        });
        const total = median(samples);
        if (mode === 'off') {
          baseline = total;
        }
        const cleanup = total - baseline;
        const microsecondsPerProperty = (cleanup * 1000) / propertyCount;

        const cells = [
          name,
          propertyCount,
          mode,
          total.toFixed(0),
          mode === 'off' ? '' : cleanup.toFixed(0),
          mode === 'off' ? '' : microsecondsPerProperty.toFixed(2),
          formatSamples(samples),
        ];
        console.log(`| ${cells.join(' | ')} |`);
        if (mode !== 'off') {
          reportResult({
            name: `${name}, ${propertyCount} properties, ${mode}: per property`,
            unit: 'µs',
            value: microsecondsPerProperty,
          });
        }
      }
    }
  }
} finally {
  fs.rmSync(root, {force: true, recursive: true});
}
