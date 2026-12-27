/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

'use strict';

test('error with a cause and own properties', () => {
  const error = new TypeError('outer', {cause: new Error('inner')});
  error.code = 'E_OUTER';
  error.details = {
    bigint: 1n,
    bytes: new Uint8Array([1, 2]),
    date: new Date(0),
    fn: function named() {},
    infinity: Infinity,
    map: new Map([[1, {two: 2}]]),
    nan: NaN,
    regexp: /a/g,
    set: new Set(['a']),
    symbol: Symbol('a'),
    undefined,
  };
  error.details.self = error.details;
  throw error;
});

test('aggregate error', () => {
  throw new AggregateError([new Error('first')], 'aggregate');
});

test('matcher error', () => {
  expect(new Map([[1, NaN]])).toEqual(new Map());
});

test('passes', () => {
  console.log('logged');
});

test.skip('skipped', () => {});

test.todo('todo');
