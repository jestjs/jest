/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

const {describeNumber} = require('./math');

test('describes a negative number', () => {
  expect(describeNumber(-1)).toBe('negative');
});

test.skip('is skipped', () => {});

test.todo('is not written');
