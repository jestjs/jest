/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import runJest from '../runJest';

test('rejects a boolean option with another value', () => {
  const {exitCode, stderr} = runJest('each', ['--ci=1']);

  expect(stderr).toContain(
    'The --ci option must be true or false, but received "1".',
  );
  expect(exitCode).toBe(1);
});
