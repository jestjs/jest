/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 * @jest-environment-options {"globalsCleanup": "on"}
 */

const saveGlobal = require('../saveGlobal');

test('sets a global', () => {
  saveGlobal('on');
});
