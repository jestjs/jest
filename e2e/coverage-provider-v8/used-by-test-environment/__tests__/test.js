/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

const loadedLate = require('../loadedLate');
const {covered} = require('../module');

test('covered', () => {
  expect(covered()).toBe('covered');
  expect(loadedLate.covered()).toBe('covered');
});
