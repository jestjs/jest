/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

const {fail: importedFail, expect, test} = require('@jest/globals');

test('is not a global', () => {
  expect(typeof fail).toBe('undefined');
});

test('imported', () => {
  importedFail('imported');
});
