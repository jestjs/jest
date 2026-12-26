/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import runJest from '../runJest';

test('overriding native promise does not freeze Jest', () => {
  const run = runJest('override-globals');
  expect(run.stderr).toMatch(/PASS __tests__(\/|\\)index.js/);
});

test('has a duration even if time is faked', () => {
  const regex = /works well \((\d+) ms\)/;
  const {stderr} = runJest('override-globals', ['--verbose']);

  expect(stderr).toMatch(regex);

  const [, duration] = stderr.match(regex)!;

  expect(Number(duration)).toBeGreaterThan(0);
});

test('matchers work when a test replaces `Object`, `Array` and `ArrayBuffer`', () => {
  const {exitCode, stderr} = runJest('override-globals', ['objectAndArray']);

  expect(stderr).toContain('2 passed');
  expect(exitCode).toBe(0);
});
