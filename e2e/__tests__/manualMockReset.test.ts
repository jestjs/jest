/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import runJest from '../runJest';

const DIR = 'manual-mock-reset';

test('manual mocks are restored by an explicit resetAllMocks', () => {
  const result = runJest(DIR, [
    '--runTestsByPath',
    '__tests__/explicit.test.ts',
  ]);
  expect(result.exitCode).toBe(0);
});

test('manual mocks are restored under resetMocks', () => {
  const result = runJest(DIR, [
    '--resetMocks',
    '--runTestsByPath',
    '__tests__/automatic.test.ts',
  ]);
  expect(result.exitCode).toBe(0);
});

test('older test environments can still use manual mocks', () => {
  const result = runJest(DIR, [
    '--runTestsByPath',
    '__tests__/oldEnvironment.test.ts',
  ]);
  expect(result.exitCode).toBe(0);
});

test('restores a CommonJS manual mock of an ESM package', () => {
  const result = runJest(
    DIR,
    ['--runTestsByPath', '__tests__/esmRequire.test.ts'],
    {nodeOptions: '--experimental-vm-modules --no-warnings'},
  );
  expect(result.exitCode).toBe(0);
});
