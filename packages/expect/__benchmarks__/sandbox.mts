/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Measures matchers and `pretty-format` inside a test file. Every case is one
 * test that makes the same call many times:
 *
 *   format         `format` from `pretty-format` on a nested object
 *   toBe           `toBe` on a number
 *   toEqual-array  `toEqual` on two arrays of 10,000 numbers
 *   toEqual-object `toEqual` on two small objects
 *
 * `expect`, `@jest/expect-utils` and `pretty-format` run inside the test file's
 * vm context. The test environment decides what a read of a global such as
 * `Error` costs there, and these packages read globals for every value. Their
 * other benchmarks run in plain Node and miss that cost. `toEqual-array` shows
 * it best. `toBe` reads few globals, so its difference is easily lost in noise.
 *
 * This spawns the built CLI, so run `yarn build:js` first.
 *
 * To start the test, run:
 *   node packages/expect/__benchmarks__/sandbox.mts
 *   node packages/expect/__benchmarks__/sandbox.mts toBe
 *
 * The argument is the case. `startup` is the same fixture with one call, and
 * `calls` is `total` minus `startup`. To compare two revisions, run
 * `yarn compare-benchmark` with `expect/sandbox`.
 */

import * as os from 'node:os';
import * as path from 'node:path';
import fs from 'graceful-fs';
import {reportResult} from '../../../benchmarks/reportResult.mts';
import {sampleJestWallTimes} from '../../../benchmarks/sampleJestWallTimes.mts';
import {formatSamples, median} from '../../../benchmarks/samples.mts';

const PRETTY_FORMAT = path.resolve(
  import.meta.dirname,
  '../../pretty-format/build/index.js',
);

const CREATE_USER = `
const createUser = () => ({
  active: true,
  address: {city: 'Oslo', zip: 150},
  id: 1,
  name: 'user',
  roles: ['admin', 'editor'],
});
`;

const CASES = {
  format: {
    calls: 150_000,
    source: `
const {format} = require(${JSON.stringify(PRETTY_FORMAT)});
${CREATE_USER}
const user = createUser();
const expected = [
  'Object {',
  '  "active": true,',
  '  "address": Object {',
  '    "city": "Oslo",',
  '    "zip": 150,',
  '  },',
  '  "id": 1,',
  '  "name": "user",',
  '  "roles": Array [',
  '    "admin",',
  '    "editor",',
  '  ],',
  '}',
].join('\\n');

test('format', () => {
  let matches = 0;
  for (let index = 0; index < callCount; index++) {
    if (format(user) === expected) matches++;
  }
  assert.strictEqual(matches, callCount);
});
`,
  },
  toBe: {
    calls: 100_000,
    source: `
test('toBe', () => {
  for (let index = 0; index < callCount; index++) {
    expect(index).toBe(index);
  }
  assert.strictEqual(expect.getState().assertionCalls, callCount);
});
`,
  },
  'toEqual-array': {
    calls: 300,
    source: `
const createNumbers = () => Array.from({length: 10_000}, (_, index) => index);
const numbers = createNumbers();
const sameNumbers = createNumbers();

test('toEqual-array', () => {
  for (let index = 0; index < callCount; index++) {
    expect(numbers).toEqual(sameNumbers);
  }
  assert.strictEqual(expect.getState().assertionCalls, callCount);
});
`,
  },
  'toEqual-object': {
    calls: 50_000,
    source: `
${CREATE_USER}
const user = createUser();
const sameUser = createUser();

test('toEqual-object', () => {
  for (let index = 0; index < callCount; index++) {
    expect(user).toEqual(sameUser);
  }
  assert.strictEqual(expect.getState().assertionCalls, callCount);
});
`,
  },
};

const TEST_COUNT_REPORTER = path.resolve(
  import.meta.dirname,
  '../../../benchmarks/testCountReporter.mts',
);

function writeFixture(cwd: string, name: string, testSource: string) {
  fs.mkdirSync(path.join(cwd, '__tests__'), {recursive: true});

  const manifest = {
    jest: {
      reporters: ['default', TEST_COUNT_REPORTER],
      testEnvironment: 'node',
      transform: {},
    },
    name: `expect-sandbox-benchmark-${name}`,
    private: true,
    version: '0.0.0',
  };
  fs.writeFileSync(
    path.join(cwd, 'package.json'),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );
  fs.writeFileSync(
    path.join(cwd, '__tests__', 'benchmark.test.js'),
    `const assert = require('node:assert');
const callCount = Number(process.env.BENCHMARK_CALLS);
${testSource}`,
  );
}

function timeCalls(cwd: string, count: number) {
  return sampleJestWallTimes(cwd, {
    BENCHMARK_CALLS: String(count),
    BENCHMARK_TESTS: '1',
    // `JEST_JASMINE=1` in the shell makes Jest run `jest-jasmine2`.
    JEST_JASMINE: '',
  });
}

const args = process.argv.slice(2);
const onlyCase = args[0];

if (
  args.length > 1 ||
  (onlyCase !== undefined && !Object.hasOwn(CASES, onlyCase))
) {
  throw new Error(
    `the only argument is a case (${Object.keys(CASES).join(', ')})`,
  );
}

const STARTUP_CALLS = 1;
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'expect-benchmark-'));

try {
  for (const [name, {calls: callCount, source}] of Object.entries(CASES)) {
    if (onlyCase !== undefined && name !== onlyCase) continue;

    const cwd = path.join(root, name);
    writeFixture(cwd, name, source);

    const startupSamples = timeCalls(cwd, STARTUP_CALLS);
    const startup = median(startupSamples);
    const totalSamples = timeCalls(cwd, callCount);
    const total = median(totalSamples);
    const calls = total - startup;
    const microsecondsPerCall = (calls * 1000) / (callCount - STARTUP_CALLS);

    console.log(
      [
        `${name.padEnd(14)} ${String(callCount).padStart(7)} calls`,
        `total ${total.toFixed(0)} ms`,
        `startup ${startup.toFixed(0)} ms`,
        `calls ${calls.toFixed(0)} ms`,
        `per call ${microsecondsPerCall.toFixed(2)} µs`,
        `(total samples ${formatSamples(totalSamples)}, startup samples ${formatSamples(startupSamples)})`,
      ].join(' | '),
    );
    reportResult({
      name: `${name}, ${callCount} calls: per call`,
      unit: 'µs',
      value: microsecondsPerCall,
    });
  }
} finally {
  fs.rmSync(root, {force: true, recursive: true});
}
