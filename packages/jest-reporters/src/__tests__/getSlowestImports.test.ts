/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import {stripVTControlCharacters} from 'node:util';
import getSlowestImports from '../getSlowestImports';

const rootDir = path.resolve('/root');

const format = (
  imports: Record<string, [total: number, self: number, count: number]>,
) =>
  stripVTControlCharacters(
    getSlowestImports(
      Object.fromEntries(
        Object.entries(imports).map(([file, [totalTime, selfTime, count]]) => [
          path.resolve(rootDir, file),
          {count, selfTime, totalTime},
        ]),
      ),
      rootDir,
    ),
  ).replaceAll('\\', '/');

test('sorts by total time', () => {
  expect(
    format({
      '../shared/index.js': [12_345.6, 40, 1200],
      'fast.js': [0.4, 0.4, 1],
      'src/index.js': [1500, 1499.5, 3],
    }),
  ).toMatchInlineSnapshot(`
    "Slowest imports (3 of 3 modules, summed over all test files)
          Total       Self      Loads  Module
       12.346 s    0.040 s       1200  ../shared/index.js
        1.500 s    1.500 s          3  src/index.js
        0.000 s    0.000 s          1  fast.js"
  `);
});

test('lists ten modules', () => {
  const lines = format(
    Object.fromEntries(
      Array.from({length: 12}, (_, index) => [`${index}.js`, [index, 0, 1]]),
    ),
  ).split('\n');

  expect(lines[0]).toBe(
    'Slowest imports (10 of 12 modules, summed over all test files)',
  );
  expect(lines).toHaveLength(12);
  expect(lines[2]).toMatch(/ {2}11\.js$/);
  expect(lines.at(-1)).toMatch(/ {2}2\.js$/);
});
