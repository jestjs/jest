/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

'use strict';

jest.mock('../');
const importedFn = require('../');
const localFn = jest.fn();

test('first test', () => {
  importedFn();
  localFn();

  expect(importedFn).toHaveBeenCalledTimes(1);
  expect(localFn).toHaveBeenCalledTimes(1);
});

test('second test', () => {
  importedFn();
  localFn();

  expect(importedFn).toHaveBeenCalledTimes(1);
  expect(localFn).toHaveBeenCalledTimes(1);
});

const localFnWithImplementation = jest.fn(() => 'initial');

test('a test can change an implementation', () => {
  localFnWithImplementation.mockReturnValue('changed');

  expect(localFnWithImplementation()).toBe('changed');
});

test('the next test gets the initial implementation', () => {
  expect(localFnWithImplementation()).toBe('initial');
});

describe('spies', () => {
  const object = {method: () => 'original'};
  const spy = jest.spyOn(object, 'method').mockReturnValue('from the top');

  test('call the original method after a change at the top level', () => {
    expect(object.method()).toBe('original');
    expect(spy).toHaveBeenCalledTimes(1);
  });

  describe('changed in beforeEach', () => {
    beforeEach(() => {
      spy.mockReturnValue('from beforeEach');
    });

    test.each([1, 2])('keep the change in test %i', () => {
      expect(object.method()).toBe('from beforeEach');
    });
  });
});
