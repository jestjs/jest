/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

jest.mock('../src/service');

test('loads a module twice', () => {
  require('../src/index');
  require('../src/index');
  jest.resetModules();
  require('../src/index');
  expect(require('../src/service')).toBe('mock');
});
