/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import runJest from '../runJest';

test('use the custom resolver', () => {
  const result = runJest('custom-resolver');
  expect(result.exitCode).toBe(0);
});

test("does not use the custom resolver for Jest's own dependencies", () => {
  const result = runJest('custom-resolver-internal-modules');
  expect(result.exitCode).toBe(0);
});
