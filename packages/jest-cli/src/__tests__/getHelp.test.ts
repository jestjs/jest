/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {options} from '../args';
import getHelp from '../getHelp';

const lines = getHelp().split('\n');

test('lists all options', () => {
  for (const name of ['help', 'version', ...Object.keys(options)]) {
    expect(lines).toContainEqual(expect.stringMatching(` --${name} `));
  }
});

test.each([
  {columns: 75, max: 75},
  {columns: 200, max: 80},
])('uses up to $max of $columns columns', ({columns, max}) => {
  const lengths = getHelp(columns)
    .split('\n')
    .slice(1)
    .map(line => line.length);

  expect(Math.max(...lengths)).toBeLessThanOrEqual(max);
});

test('shows the names, description and values of an option', () => {
  const getLines = (name: string, count: number) => {
    const start = lines.findIndex(line => line.includes(`--${name} `));
    return lines.slice(start, start + count);
  };

  expect(lines[0]).toMatch('Usage: jest ');
  expect(getLines('help', 2)).toEqual([
    '  -h, --help                        Show help [boolean]',
    '      --version                     Show version number [boolean]',
  ]);
  expect(getLines('testEnvironment', 1)).toEqual([
    '      --env, --testEnvironment      The test environment used for all tests.',
  ]);
  expect(getLines('coverageProvider', 2)).toEqual([
    '      --coverageProvider            Select between Babel and V8 to collect',
    '                                    coverage [babel | v8]',
  ]);
  expect(lines.at(-1)).toBe('Documentation: https://jestjs.io/docs/cli');
});
