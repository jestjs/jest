/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

'use strict';

const callable = jest.fn(() => 'root-original');
callable.get = jest.fn(() => 'get-original');

const named = jest.fn(() => 'named-original');
let getterReads = 0;
Object.defineProperties(callable, {
  named: {
    enumerable: true,
    get() {
      getterReads++;
      return named;
    },
  },
  unused: {
    enumerable: true,
    get() {
      throw new Error('The getter should not be read while loading the mock');
    },
  },
});
callable.getGetterReads = () => getterReads;
module.exports = callable;
