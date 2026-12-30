/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

const {double} = require('./math');

test('fails with values that JSON cannot represent', () => {
  expect(new Map([[double(1), NaN]])).toEqual(new Map());
});

test('fails with nested errors', () => {
  throw new AggregateError([new TypeError('nested')], 'several', {
    cause: Object.assign(new Error('the cause'), {code: 'E_CAUSE'}),
  });
});
