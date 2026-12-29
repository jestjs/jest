/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

'use strict';

jest.mock('../manualWidget');
const {Greeter, bar, foo} = require('../manualWidget');

test('first test overrides manual mocks', () => {
  const greeter = new Greeter();
  foo.mockImplementation(() => 'override');
  bar.mockReturnValue('bar-override');
  greeter.greet.mockImplementation(() => 'greet-override');

  expect(foo()).toBe('override');
  expect(bar()).toBe('bar-override');
  expect(greeter.greet()).toBe('greet-override');
});

test('second test sees the manual implementations again after auto reset', () => {
  const greeter = new Greeter();
  expect(foo()).toBe('original');
  expect(bar()).toBe('bar-original');
  expect(greeter.greet()).toBe('proto-original');
});
