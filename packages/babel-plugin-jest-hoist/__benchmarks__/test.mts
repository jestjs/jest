/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Measures one pass of the plugin over a test file that is already parsed.
 * Parsing and printing are left out: they take most of a transform, and the
 * share of the plugin is smaller than their noise.
 *
 * Each case runs with 10 and with 200 mocks. If the time per mock is clearly
 * higher at the larger size, a cost grows faster than the number of mocks.
 *
 * To start the test, build the repo and run:
 *   node --allow-natives-syntax packages/babel-plugin-jest-hoist/__benchmarks__/test.mts
 */

import * as assert from 'node:assert';
import {parseSync, transformFromAstSync} from '@babel/core';
import {Suite} from 'bench-node';
import jestHoist from 'babel-plugin-jest-hoist';
import {createTableReporter} from '../../../benchmarks/createTableReporter.mts';

const MOCK_COUNTS = [10, 200];

const CASES = {
  'conditional mocks': (index: number) =>
    `if (process.env.MOCK_${index}) jest.mock('./module${index}', () => ({value: ${index}}));`,
  'conditional mocks next to other code': (index: number) =>
    `if (process.env.MOCK_${index}) {\n  setup(${index});\n  jest.mock('./module${index}', () => ({value: ${index}}));\n}`,
  'mocks with a constant': (index: number) =>
    `const mockValue${index} = {value: ${index}};\njest.mock('./module${index}', () => mockValue${index});`,
  'no mocks': (index: number) => `setup(${index});`,
  'top-level mocks': (index: number) =>
    `jest.mock('./module${index}', () => ({value: ${index}}));`,
};
type Case = keyof typeof CASES;

function createTestFile(name: Case, mockCount: number) {
  const indexes = Array.from({length: mockCount}, (_, index) => index);
  return [
    ...indexes.map(index => `import module${index} from './module${index}';`),
    ...indexes.map(index => CASES[name](index)),
    ...indexes.map(
      index =>
        `test('module ${index}', () => {\n  expect(module${index}.value).toBe(${index});\n});`,
    ),
  ].join('\n');
}

const babelOptions = {babelrc: false, configFile: false, plugins: [jestHoist]};

function assertReplacesJest(name: Case, code: string, mockCount: number) {
  const output = transformFromAstSync(parseSync(code, babelOptions)!, code, {
    ...babelOptions,
    compact: false,
  })!.code!;
  const replacedCalls = output.match(/_getJestObj\(\)\.mock\(/g);

  assert.strictEqual(
    replacedCalls?.length ?? 0,
    name === 'no mocks' ? 0 : mockCount,
    `${name}: wrong number of calls with the getter`,
  );
}

const suite = new Suite({reporter: createTableReporter('ms')});

for (const name of Object.keys(CASES) as Array<Case>) {
  for (const mockCount of MOCK_COUNTS) {
    const code = createTestFile(name, mockCount);
    assertReplacesJest(name, code, mockCount);

    const ast = parseSync(code, babelOptions)!;
    suite.add(`${name}, ${mockCount}`, () => {
      transformFromAstSync(ast, code, {...babelOptions, code: false});
    });
  }
}

await suite.run();
