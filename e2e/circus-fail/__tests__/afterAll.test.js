/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

const {fail} = require('@jest/globals');

afterAll(() => {
  fail('afterAll');
});

test('passes', () => {});
