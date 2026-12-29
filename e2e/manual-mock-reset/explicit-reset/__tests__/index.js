/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

'use strict';

jest.mock('../manualWidget');
const {Greeter, bar, foo} = require('../manualWidget');

test('manual mock starts with its defined implementation and can be overridden', () => {
  const greeter = new Greeter();
  expect(foo()).toBe('original');
  expect(bar()).toBe('bar-original');
  expect(greeter.greet()).toBe('proto-original');

  foo.mockImplementation(() => 'override');
  bar.mockReturnValue('bar-override');
  greeter.greet.mockImplementation(() => 'greet-override');
  expect(foo()).toBe('override');
  expect(bar()).toBe('bar-override');
  expect(greeter.greet()).toBe('greet-override');
});

test('resetAllMocks restores manual mocks but not regular mocks', () => {
  const greeter = new Greeter();
  const regular = jest.fn(() => 'regular-original');
  regular.mockImplementation(() => 'regular-override');

  jest.resetAllMocks();

  expect(foo()).toBe('original');
  expect(bar()).toBe('bar-original');
  expect(greeter.greet()).toBe('proto-original');
  expect(regular()).toBeUndefined();
});

test('resetting a manual mock itself opts it out of restoration', () => {
  bar.mockReset();
  expect(bar()).toBeUndefined();

  jest.resetAllMocks();
  expect(bar()).toBeUndefined();
  expect(foo()).toBe('original');
});
