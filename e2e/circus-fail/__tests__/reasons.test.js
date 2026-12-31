/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

const {fail} = require('@jest/globals');

test('string', () => {
  fail('The truth hurts!');
});

test('error', () => {
  fail(new Error('boom'));
});

test('no reason', () => {
  fail();
});

test('twice', () => {
  fail('first');
  fail('second');
});
