/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
'use strict';
const afterTest = require('../../afterTest');
test('access environment methods after done', () => {
  afterTest(() => {
    jest.clearAllTimers();
  });
});
