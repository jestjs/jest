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

describe('values that cannot be copied', () => {
  const createDetachedBuffer = () => {
    const buffer = new ArrayBuffer(8);
    structuredClone(buffer, {transfer: [buffer]});
    return buffer;
  };
  const createRevokedProxy = () => {
    const {proxy, revoke} = Proxy.revocable({}, {});
    revoke();
    return proxy;
  };

  test.each([
    ['a detached buffer', createDetachedBuffer()],
    ['a revoked proxy', createRevokedProxy()],
  ])('replaces %s, and keeps the values around it', (_name, value) => {
    expect(sendAsJson({after: 2, before: 1, value})).toEqual({
      after: 2,
      before: 1,
      value: '[Could not be copied]',
    });
  });

  test('keeps the pattern of a regular expression that reports another one', () => {
    const regexp = Object.defineProperty(/a/g, 'source', {value: '('});

    expect(sendAsJson(regexp)).toEqual(/a/g);
  });

  test('replaces a regular expression with invalid flags', () => {
    class WithInvalidFlags extends RegExp {
      override get unicode() {
        return true;
      }
      override get unicodeSets() {
        return true;
      }
    }

    expect(sendAsJson([new WithInvalidFlags('a'), 1])).toEqual([
      '[Could not be copied]',
      1,
    ]);
  });

  test('names a function whose name is not a string', () => {
    const fn = Object.defineProperty(() => {}, 'name', {value: Symbol('a')});

    expect(sendAsJson(fn)).toBe('[Function anonymous]');
  });

  test('keeps the bytes of a typed array subclass with its own tag', () => {
    class Tagged extends Uint8Array {
      get [Symbol.toStringTag]() {
        return 'Tagged' as 'Uint8Array';
      }
    }

    expect(sendAsJson(new Tagged([1, 2]))).toEqual(new Uint8Array([1, 2]));
  });
});

describe('size limit', () => {
  test('stops at a getter that returns a new object every time', () => {
    const createEndless = (): object => ({
      get next() {
        return createEndless();
      },
    });

    const received = sendAsJson([createEndless(), 'kept']);

    expect(received[0].next.next).toBeDefined();
    expect(received[1]).toBe('kept');
  });

  test.each([
    ['array', Array.from({length: 200_000}, () => 1)],
    ['sparse array', Object.assign([], {length: 4e9})],
    ['set', new Set(Array.from({length: 200_000}, (_, index) => index))],
  ])('truncates a large %s', (_name, value) => {
    const items = [...sendAsJson({value}).value];

    expect(items.length).toBeLessThan(101_000);
    expect(items.at(-1)).toBe('[Truncated]');
  });

  test('replaces binary data over 100,000 bytes', () => {
    expect(sendAsJson(new Uint8Array(100_000))).toHaveLength(100_000);
    expect(sendAsJson(new Uint8Array(100_001))).toBe('[Truncated]');
  });

  test('keeps an error next to a large value', () => {
    const error = new Error('outer', {cause: new Error('inner')});

    const received = sendAsJson({
      actual: Array.from({length: 200_000}, () => 1),
      error,
    });

    expect(received.error.stack).toBe(error.stack);
    expect(received.error.cause.message).toBe('inner');
    expect(received.actual.at(-1)).toBe('[Truncated]');
  });

  test('keeps the message and stack of an error with large properties', () => {
    const error = Object.assign(new Error('boom'), {
      items: Array.from({length: 200_000}, () => ({})),
    });

    const received = sendAsJson(error);

    expect(received.message).toBe('boom');
    expect(received.stack).toBe(error.stack);
    expect(received.items.at(-1)).toBe('[Truncated]');
  });
});

test('does not overflow the stack on deeply nested values', () => {
  let value: object = {};
  for (let depth = 0; depth < 50_000; depth++) {
    value = {value};
  }

  expect(() => sendAsJson(value)).not.toThrow();
});
