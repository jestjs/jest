/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
const value = await Promise.resolve('test file');

test('test and setup files with top-level await run as ES modules', () => {
  expect(value).toBe('test file');
  expect(globalThis.fromSetup).toBe('setup');
  expect(globalThis.fromSetupAfterEnv).toBe('setupAfterEnv');
});
