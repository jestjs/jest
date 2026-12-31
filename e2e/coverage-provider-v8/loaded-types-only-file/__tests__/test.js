/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

require('../types');
const {covered} = require('../module');

test('covered', () => {
  expect(covered()).toBe('covered');
});
