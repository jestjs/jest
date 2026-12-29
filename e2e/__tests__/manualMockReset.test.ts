/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import runJest from '../runJest';

test('manual mocks are restored by an explicit resetAllMocks', () => {
  const result = runJest('manual-mock-reset/explicit-reset');
  expect(result.exitCode).toBe(0);
});

test('manual mocks are restored under resetMocks', () => {
  const result = runJest('manual-mock-reset/with-auto-reset');
  expect(result.exitCode).toBe(0);
});
