/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
import {createIgnoreMatcher} from '../common';

test('ignores nothing without a pattern', () => {
  expect(createIgnoreMatcher(undefined)('node_modules/a.js')).toBe(false);
});

test('matches a regular expression', () => {
  const isIgnored = createIgnoreMatcher(/node_modules/);

  expect(isIgnored('node_modules/a.js')).toBe(true);
  expect(isIgnored('src/a.js')).toBe(false);
});

test('calls a function', () => {
  const isIgnored = createIgnoreMatcher(path => path.endsWith('.snap'));

  expect(isIgnored('src/a.snap')).toBe(true);
  expect(isIgnored('src/a.js')).toBe(false);
});

test('matches Windows paths with forward slashes', () => {
  expect(createIgnoreMatcher(/^src\/a/)('src\\a.js')).toBe(true);
  expect(createIgnoreMatcher(path => path === 'src/a.js')('src\\a.js')).toBe(
    true,
  );
});

test('matches a path with a repeated separator', () => {
  expect(createIgnoreMatcher(/^src\/a/)('src//a.js')).toBe(true);
});
