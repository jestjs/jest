/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import runJest from '../runJest';

test('resolve platform modules', () => {
  const result = runJest('resolve');
  expect(result.exitCode).toBe(0);
});

test('shows native binding load errors without suggesting a jsdom install', () => {
  const {exitCode, stderr} = runJest('resolve', ['--env=jsdom'], {
    nodeOptions: '--require ./failedNativeBinding.cjs',
  });

  expect(exitCode).toBe(1);
  expect(stderr).toContain('Cannot find native binding');
  expect(stderr).toContain('WASI binding not found');
  expect(stderr).toContain('ERR_DLOPEN_FAILED');
  expect(stderr).toContain('resolver.win32-x64-msvc.node');
  expect(stderr).not.toContain('make sure to install it separately');
});
