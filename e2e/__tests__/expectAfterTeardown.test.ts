/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import runJest from '../runJest';

test('points at an assertion that is still running after teardown', () => {
  const {exitCode, stderr} = runJest('expect-after-teardown');

  expect(exitCode).toBe(1);
  expect(stderr).toContain(
    'You are trying to use `expect` after the Jest environment has been torn down.',
  );
  expect(stderr).toContain('lateExpect.test.js:12:');
});
