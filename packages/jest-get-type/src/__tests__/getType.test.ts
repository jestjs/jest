/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 */

import {createContext, runInContext} from 'node:vm';

import {getType} from '../';

describe('.getType()', () => {
  test('null', () => expect(getType(null)).toBe('null'));
  test('undefined', () => expect(getType(undefined)).toBe('undefined'));
  test('object', () => expect(getType({})).toBe('object'));
  test('array', () => expect(getType([])).toBe('array'));
  test('number', () => expect(getType(1)).toBe('number'));
  test('string', () => expect(getType('oi')).toBe('string'));
  test('function', () => expect(getType(() => {})).toBe('function'));
  test('boolean', () => expect(getType(true)).toBe('boolean'));
  test('symbol', () => expect(getType(Symbol.for('a'))).toBe('symbol'));
  test('regexp', () => expect(getType(/abc/)).toBe('regexp'));
  test('map', () => expect(getType(new Map())).toBe('map'));
  test('set', () => expect(getType(new Set())).toBe('set'));
  test('date', () => expect(getType(new Date())).toBe('date'));
  test('bigint', () => expect(getType(BigInt(1))).toBe('bigint'));

  test('subclasses', () => {
    class MyRegExp extends RegExp {}
    class MyMap extends Map {}
    class MySet extends Set {}
    class MyDate extends Date {}

    expect(getType(new MyRegExp('abc'))).toBe('regexp');
    expect(getType(new MyMap())).toBe('map');
    expect(getType(new MySet())).toBe('set');
    expect(getType(new MyDate())).toBe('date');
  });

  test('values from another realm', () => {
    const context = createContext({});

    expect(getType(runInContext('/abc/', context))).toBe('regexp');
    expect(getType(runInContext('new Map()', context))).toBe('map');
    expect(getType(runInContext('new Set()', context))).toBe('set');
    expect(getType(runInContext('new Date()', context))).toBe('date');
    expect(getType(runInContext('({})', context))).toBe('object');
  });

  test('subclass with its own Symbol.toStringTag', () => {
    class MyMap extends Map {
      get [Symbol.toStringTag]() {
        return 'MyMap';
      }
    }

    expect(getType(new MyMap())).toBe('object');
  });

  test('replaced global constructor', () => {
    const originalDate = globalThis.Date;
    // @ts-expect-error a test may replace the global with a non-constructor
    globalThis.Date = {now: () => 1};
    try {
      expect(getType(new originalDate())).toBe('date');
    } finally {
      globalThis.Date = originalDate;
    }
  });
});
