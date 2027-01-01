/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 * @jest-environment ./oldEnvironment.js
 */

jest.mock('../manualWidget');

test('an environment without the new mocker capability keeps the old behavior', () => {
  const {foo} = require('../manualWidget');
  const regular = jest.fn(() => 'regular-original');

  expect(foo()).toBe('original');
  expect(regular()).toBe('regular-original');

  jest.resetAllMocks();

  expect(foo()).toBeUndefined();
  expect(regular()).toBeUndefined();
});
