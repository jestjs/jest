/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

jest.mock('fs');
jest.mock('../src/user');

test('uses the mocks that the resolver finds', () => {
  expect(require('../src/user')()).toBe('mocked user');
  expect(require('fs').readFileSync()).toBe('mocked fs');
  expect(require('some-package')()).toBe('mocked package');
  expect(require('@scope/some-package')()).toBe('mocked scoped package');
});
