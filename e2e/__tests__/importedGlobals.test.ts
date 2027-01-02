/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import runJest from '../runJest';

test('imported globals', () => {
  const result = runJest('imported-globals');
  expect(result.exitCode).toBe(0);
});

test('imported globals work when a setup file imports `@jest/globals`', () => {
  const result = runJest('imported-globals-setup-files');
  expect(result.exitCode).toBe(0);
});

test('imported globals stay the same when a setup file replaces a global', () => {
  const result = runJest('imported-globals-replaced-global');
  expect(result.exitCode).toBe(0);
});
