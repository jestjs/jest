/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import runJest from '../runJest';

test('each test file uses its own `globalsCleanup` mode', () => {
  const {exitCode, stdout} = runJest('globals-cleanup-mode', ['--runInBand']);

  expect(stdout).toBe('default: deleted\noff: kept\non: deleted\nsoft: warns');
  expect(exitCode).toBe(0);
});
