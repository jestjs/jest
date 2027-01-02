/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Measures one pass of the plugin over a test file that is already parsed.
 * Parsing and printing are left out: they take most of a transform, and the
 * share of the plugin is smaller than their noise. The time includes Babel's
 * copy of the syntax tree and its traversal. The cases `without the plugin`
 * run an empty plugin, so that this part of the time is known: in a file
 * without mocks, the plugin costs the difference.
 *
 * Each case runs with 10 and with 200 statements of its kind. If the time per
 * statement is clearly higher at the larger size, a cost grows faster than
 * the size of the file.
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
// Most test files have a few mocks and much other code.
const FEW_MOCKS = 5;

const CASES = {
  'conditional mocks': (index: number) =>
    `if (process.env.MOCK_${index}) jest.mock('./module${index}', () => ({value: ${index}}));`,
  'conditional mocks next to other code': (index: number) =>
    `if (process.env.MOCK_${index}) {\n  setup(${index});\n  jest.mock('./module${index}', () => ({value: ${index}}));\n}`,
  'few mocks': (index: number) =>
    index < FEW_MOCKS
      ? `jest.mock('./module${index}', () => ({value: ${index}}));`
      : `setup(${index});`,
  'jest calls without mocks': (index: number) =>
    `jest.spyOn(module${index}, 'value').mockReturnValue(${index});`,
  'mocks with a constant': (index: number) =>
    `const value${index} = {value: ${index}};\njest.mock('./module${index}', () => value${index});`,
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
// Without a visitor, Babel skips the traversal.
function emptyPlugin() {
  return {visitor: {ExpressionStatement() {}}};
}
const optionsWithoutThePlugin = {...babelOptions, plugins: [emptyPlugin]};
const CASES_TO_RUN_WITHOUT_THE_PLUGIN = new Set<Case>([
  'few mocks',
  'jest calls without mocks',
  'no mocks',
]);

// A call next to other code stays in its block, below the imports.
const CASES_WITHOUT_HOISTED_CALLS = new Set<Case>([
  'conditional mocks next to other code',
  'jest calls without mocks',
  'no mocks',
]);

function getHoistedCallCount(name: Case, mockCount: number) {
  if (CASES_WITHOUT_HOISTED_CALLS.has(name)) {
    return 0;
  }
  return name === 'few mocks' ? FEW_MOCKS : mockCount;
}

function assertHoists(name: Case, code: string, mockCount: number) {
  const output = transformFromAstSync(parseSync(code, babelOptions)!, code, {
    ...babelOptions,
    compact: false,
  })!.code!;
  const aboveImports = output.slice(0, output.indexOf('import module0'));

  assert.strictEqual(
    aboveImports.match(/_getJestObj\(\)\.mock\(/g)?.length ?? 0,
    getHoistedCallCount(name, mockCount),
    `${name}: wrong number of calls above the imports`,
  );
  assert.strictEqual(
    aboveImports.match(/const value\d+ =/g)?.length ?? 0,
    name === 'mocks with a constant' ? mockCount : 0,
    `${name}: wrong number of constants above the imports`,
  );
}

const suite = new Suite({reporter: createTableReporter('ms')});

for (const name of Object.keys(CASES) as Array<Case>) {
  for (const mockCount of MOCK_COUNTS) {
    const code = createTestFile(name, mockCount);
    assertHoists(name, code, mockCount);

    const ast = parseSync(code, babelOptions)!;
    suite.add(`${name}, ${mockCount}`, () => {
      transformFromAstSync(ast, code, {...babelOptions, code: false});
    });
    if (CASES_TO_RUN_WITHOUT_THE_PLUGIN.has(name)) {
      suite.add(`${name}, ${mockCount}, without the plugin`, () => {
        transformFromAstSync(ast, code, {
          ...optionsWithoutThePlugin,
          code: false,
        });
      });
    }
  }
}

await suite.run();
