/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

test('mocks a mapped module only when asked to', () => {
  expect(require('@/user')()).toBe('real user');
  jest.resetModules();
  jest.doMock('@/user');
  expect(require('@/user')()).toBe('mocked user');
});
