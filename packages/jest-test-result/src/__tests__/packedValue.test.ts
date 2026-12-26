/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {runInNewContext} from 'node:vm';
import {packValue, unpackValue} from '../packedValue';

const sendAsJson = (value: unknown): any =>
  unpackValue(JSON.parse(JSON.stringify(packValue(value))));

test.each([
  ['undefined', undefined],
  ['null', null],
  ['NaN', NaN],
  ['-Infinity', -Infinity],
  ['negative zero', -0],
  ['a bigint', 10n],
  ['a date', new Date(5)],
  ['a regular expression', /a\/b/gi],
  ['a map with object keys', new Map([[{a: 1}, new Set([1, undefined])]])],
  ['a buffer', Buffer.from('jest')],
  ['a typed array', new Float64Array([1.5, NaN])],
  ['nested objects', {['__proto__']: 1, a: [{b: undefined}]}],
])('keeps %s', (_name, value) => {
  expect(sendAsJson(value)).toStrictEqual(value);
});

test('keeps an invalid date', () => {
  expect(sendAsJson(new Date(NaN)).getTime()).toBeNaN();
});

test('keeps cyclic and shared references', () => {
  const shared = {};
  const value: Record<string, unknown> = {first: shared, second: shared};
  value.self = value;

  const received = sendAsJson(value);

  expect(received.self).toBe(received);
  expect(received.first).toBe(received.second);
});

test('keeps errors from another realm', () => {
  const error = runInNewContext(`
    const error = new RangeError('outer', {cause: new TypeError('inner')});
    error.code = 'E_OUTER';
    error;
  `);

  const received = sendAsJson(error);

  expect(received).toBeInstanceOf(Error);
  expect(received.name).toBe('RangeError');
  expect(received.message).toBe('outer');
  expect(received.stack).toBe(error.stack);
  expect(received.cause.message).toBe('inner');
  expect(Object.keys(received)).toEqual(['code']);
});

test('keeps the stack of an error from another realm that is not native', () => {
  const error = runInNewContext(`
    function OldStyleError(message) {
      this.message = message;
      Error.captureStackTrace(this, OldStyleError);
    }
    OldStyleError.prototype = Object.create(Error.prototype);
    new OldStyleError('old');
  `);

  const received = sendAsJson(error);

  expect(received).toBeInstanceOf(Error);
  expect(received.stack).toBe(error.stack);
  expect(Object.keys(received)).toEqual(['message']);
});

test('keeps the errors of an `AggregateError`', () => {
  const received = sendAsJson(new AggregateError([new Error('first')], 'all'));

  expect(received.errors[0].message).toBe('first');
});

test('names functions and symbols', () => {
  expect(sendAsJson([function foo() {}, () => {}, Symbol('bar')])).toEqual([
    '[Function foo]',
    '[Function anonymous]',
    'Symbol(bar)',
  ]);
});

test('survives a throwing getter', () => {
  const value = {
    a: 1,
    get b() {
      throw new Error('no');
    },
  };

  expect(sendAsJson(value)).toEqual({a: 1, b: '[Getter threw an error]'});
});

test('does not overflow the stack on deeply nested values', () => {
  let value: object = {};
  for (let depth = 0; depth < 50_000; depth++) {
    value = {value};
  }

  expect(() => sendAsJson(value)).not.toThrow();
});
