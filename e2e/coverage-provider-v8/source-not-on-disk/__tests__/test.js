/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

const path = require('path');
const vm = require('vm');
const {covered} = require('../module');

test('covered', () => {
  vm.runInNewContext('1 + 1', {}, {filename: path.resolve('generated.js')});

  expect(covered()).toBe('covered');
});
