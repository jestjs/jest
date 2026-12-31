/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

jest.mock('manual-reset-esm');

test('restores a CommonJS manual mock of an ESM package', () => {
  const {read} = require('manual-reset-esm');

  expect(require.resolve('manual-reset-esm')).toMatch(
    /manual-reset-esm[/\\]index\.mjs$/,
  );
  expect(read()).toBe('manual-esm-original');
  read.mockReturnValue('override');
  expect(read()).toBe('override');

  jest.resetAllMocks();

  expect(read()).toBe('manual-esm-original');
});
