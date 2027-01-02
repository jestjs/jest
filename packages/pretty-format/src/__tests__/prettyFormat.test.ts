/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/* eslint-disable local/prefer-rest-params-eventually */

import {runInNewContext} from 'node:vm';
import prettyFormat, {
  type NewPlugin,
  type PrettyFormatOptions,
  plugins as builtInPlugins,
} from '../';

function returnArguments(..._args: Array<unknown>) {
  return arguments;
}

class MyArray<T> extends Array<T> {}

function MyObject(value: unknown) {
  // @ts-expect-error
  this.name = value;
}

describe('prettyFormat()', () => {
  it('prints empty arguments', () => {
    const val = returnArguments();
    expect(prettyFormat(val)).toBe('Arguments []');
  });

  it('prints arguments', () => {
    const val = returnArguments(1, 2, 3);
    expect(prettyFormat(val)).toBe('Arguments [\n  1,\n  2,\n  3,\n]');
  });

  it('prints an empty array', () => {
    const val: Array<never> = [];
    expect(prettyFormat(val)).toBe('Array []');
  });

  it('prints an array with items', () => {
    const val = [1, 2, 3];
    expect(prettyFormat(val)).toBe('Array [\n  1,\n  2,\n  3,\n]');
  });

  it('prints a sparse array with only holes', () => {
    // eslint-disable-next-line no-sparse-arrays
    const val = [, , ,];
    expect(prettyFormat(val)).toBe('Array [\n  ,\n  ,\n  ,\n]');
  });

  it('prints a sparse array with items', () => {
    // eslint-disable-next-line no-sparse-arrays
    const val = [1, , , 4];
    expect(prettyFormat(val)).toBe('Array [\n  1,\n  ,\n  ,\n  4,\n]');
  });

  it('prints a sparse array with value surrounded by holes', () => {
    // eslint-disable-next-line no-sparse-arrays
    const val = [, 5, ,];
    expect(prettyFormat(val)).toBe('Array [\n  ,\n  5,\n  ,\n]');
  });

  it('prints a sparse array also containing undefined values', () => {
    // eslint-disable-next-line no-sparse-arrays
    const val = [1, , undefined, undefined, , 4];
    expect(prettyFormat(val)).toBe(
      'Array [\n  1,\n  ,\n  undefined,\n  undefined,\n  ,\n  4,\n]',
    );
  });

  it('prints a empty typed array', () => {
    const val = new Uint32Array(0);
    expect(prettyFormat(val)).toBe('Uint32Array []');
  });

  it('prints a typed array with items', () => {
    const val = new Uint32Array(3);
    expect(prettyFormat(val)).toBe('Uint32Array [\n  0,\n  0,\n  0,\n]');
  });

  it('prints bigint typed arrays with items', () => {
    expect(prettyFormat(BigInt64Array.of(1n, -2n))).toBe(
      'BigInt64Array [\n  1n,\n  -2n,\n]',
    );
    expect(prettyFormat(BigUint64Array.of(3n), {min: true})).toBe('[3n]');
  });

  // Float16Array is not available in Node 22.
  const {Float16Array} = globalThis as {
    Float16Array?: {of(...items: Array<number>): ArrayLike<number>};
  };
  (Float16Array ? it : it.skip)('prints a Float16Array with items', () => {
    expect(prettyFormat(Float16Array?.of(1.5, -0))).toBe(
      'Float16Array [\n  1.5,\n  -0,\n]',
    );
  });

  it('prints a shared array buffer', () => {
    const val = new SharedArrayBuffer(2);
    new Uint8Array(val)[1] = 7;
    expect(prettyFormat(val)).toBe('SharedArrayBuffer [\n  0,\n  7,\n]');
  });

  it('prints an array buffer', () => {
    const val = new ArrayBuffer(3);
    expect(prettyFormat(val)).toBe('ArrayBuffer [\n  0,\n  0,\n  0,\n]');
  });

  it('prints an data view', () => {
    const val = new DataView(new ArrayBuffer(3));
    expect(prettyFormat(val)).toBe('DataView [\n  0,\n  0,\n  0,\n]');
  });

  it('prints bytes of buffers and views from another realm', () => {
    const [buffer, view] = runInNewContext(`
      const buffer = Uint8Array.of(3, 255, 8).buffer;
      [buffer, new DataView(buffer, 1, 1)];
    `);
    expect(prettyFormat(buffer)).toBe('ArrayBuffer [\n  3,\n  -1,\n  8,\n]');
    expect(prettyFormat(view)).toBe('DataView [\n  -1,\n]');
  });

  it('prints detached buffers and views without bytes', () => {
    const buffer = new ArrayBuffer(3);
    const view = new DataView(buffer);
    structuredClone(buffer, {transfer: [buffer]});
    expect(prettyFormat(buffer)).toBe('ArrayBuffer []');
    expect(prettyFormat(view)).toBe('DataView []');
  });

  it('prints detached buffers and views from another realm without bytes', () => {
    const [buffer, view] = runInNewContext(`
      const buffer = new ArrayBuffer(3);
      const view = new DataView(buffer);
      buffer.transfer();
      [buffer, view];
    `);
    expect(prettyFormat(buffer)).toBe('ArrayBuffer []');
    expect(prettyFormat(view)).toBe('DataView []');
  });

  it('prints a nested array', () => {
    const val = [[1, 2, 3]];
    expect(prettyFormat(val)).toBe(
      'Array [\n  Array [\n    1,\n    2,\n    3,\n  ],\n]',
    );
  });

  it('prints true', () => {
    const val = true;
    expect(prettyFormat(val)).toBe('true');
  });

  it('prints false', () => {
    const val = false;
    expect(prettyFormat(val)).toBe('false');
  });

  it('prints an error', () => {
    const val = new Error();
    expect(prettyFormat(val)).toBe('[Error]');
  });

  it('prints a typed error with a message', () => {
    const val = new TypeError('message');
    expect(prettyFormat(val)).toBe('[TypeError: message]');
  });

  it('prints a function constructor', () => {
    /* eslint-disable no-new-func */
    const val = new Function();
    /* eslint-enable no-new-func */
    // In Node >=8.1.4: val.name === 'anonymous'
    expect(prettyFormat(val)).toBe('[Function anonymous]');
  });

  it('prints an anonymous callback function', () => {
    let val;
    function f(cb: () => void) {
      val = cb;
    }
    f(() => {});
    // In Node >=8.1.4: val.name === ''
    expect(prettyFormat(val)).toBe('[Function anonymous]');
  });

  it('prints an anonymous assigned function', () => {
    const val = () => {};
    const formatted = prettyFormat(val);
    // Node 6.5 infers function names
    expect(
      formatted === '[Function anonymous]' || formatted === '[Function val]',
    ).toBeTruthy();
  });

  it('prints a named function', () => {
    const val = function named() {};
    expect(prettyFormat(val)).toBe('[Function named]');
  });

  it('prints a named generator function', () => {
    const val = function* generate() {
      yield 1;
      yield 2;
      yield 3;
    };
    expect(prettyFormat(val)).toBe('[Function generate]');
  });

  it('can customize function names', () => {
    const val = function named() {};
    expect(
      prettyFormat(val, {
        printFunctionName: false,
      }),
    ).toBe('[Function]');
  });

  it('prints Infinity', () => {
    const val = Infinity;
    expect(prettyFormat(val)).toBe('Infinity');
  });

  it('prints -Infinity', () => {
    const val = -Infinity;
    expect(prettyFormat(val)).toBe('-Infinity');
  });

  describe('web collections', () => {
    const formData = (...entries: Array<[string, string]>) => {
      const data = new FormData();
      for (const [name, value] of entries) {
        data.append(name, value);
      }
      return data;
    };

    it.each([
      ['FormData', formData()],
      ['Headers', new Headers()],
      ['URLSearchParams', new URLSearchParams()],
    ])('prints an empty %s', (name, val) => {
      expect(prettyFormat(val)).toBe(`${name} {}`);
    });

    it.each([
      ['FormData', formData(['b', '1'], ['a', '2'], ['b', '3'])],
      ['URLSearchParams', new URLSearchParams('b=1&a=2&b=3')],
    ])('prints repeated keys of %s in order', (name, val) => {
      expect(prettyFormat(val)).toBe(
        `${name} {\n  "b" => "1",\n  "a" => "2",\n  "b" => "3",\n}`,
      );
    });

    it('prints Headers', () => {
      expect(prettyFormat(new Headers({Accept: '*/*', 'X-B': '1'}))).toBe(
        'Headers {\n  "accept" => "*/*",\n  "x-b" => "1",\n}',
      );
    });

    it('prints a nested URLSearchParams with min', () => {
      expect(
        prettyFormat({query: new URLSearchParams('a=1')}, {min: true}),
      ).toBe('{"query": URLSearchParams {"a" => "1"}}');
    });

    it('stops at maxDepth', () => {
      expect(
        prettyFormat({query: new URLSearchParams('a=1')}, {maxDepth: 1}),
      ).toBe('Object {\n  "query": [URLSearchParams],\n}');
    });

    // Follows the standard, and counts the entries that are read.
    const makePairs = (values: Array<unknown>) => {
      const read = jest.fn();
      class Pairs {
        entries() {
          const iterator = (function* () {
            for (const value of values) {
              read();
              yield value;
            }
          })();
          return Object.defineProperty(iterator, Symbol.toStringTag, {
            value: 'Pairs Iterator',
          });
        }
        get [Symbol.iterator]() {
          return this.entries;
        }
        get [Symbol.toStringTag]() {
          return 'Pairs';
        }
      }
      return {pairs: new Pairs(), read};
    };

    it('prints other classes that hold pairs', () => {
      expect(prettyFormat(makePairs([['a', '1']]).pairs)).toBe(
        'Pairs {\n  "a" => "1",\n}',
      );
    });

    it.each([
      [{maxDepth: 0}, '[Pairs]', 0],
      [{maxWidth: 0}, 'Pairs {\n  …\n}', 1],
      [{maxWidth: 1}, 'Pairs {\n  "a" => "1",\n  …\n}', 2],
      [
        {maxWidth: 3},
        'Pairs {\n  "a" => "1",\n  "a" => "1",\n  "a" => "1",\n}',
        3,
      ],
    ])('reads only what it prints with %p', (options, expected, count) => {
      const {pairs, read} = makePairs(
        Array.from({length: count === 3 ? 3 : 100}, () => ['a', '1']),
      );
      expect(prettyFormat(pairs, options)).toBe(expected);
      expect(read).toHaveBeenCalledTimes(count);
    });

    it('does not look for an iterator in a class without entries', () => {
      const getIterator = jest.fn();
      class Packet {
        get [Symbol.iterator]() {
          return getIterator();
        }
        get [Symbol.toStringTag]() {
          return 'Packet';
        }
      }
      expect(prettyFormat(new Packet())).toBe('Packet {}');
      expect(getIterator).not.toHaveBeenCalled();
    });

    it('does not read other iterators', () => {
      const rows = [['b', '2']].values();
      class Rows {
        a = 1;
        entries() {
          return rows;
        }
        get [Symbol.iterator]() {
          return this.entries;
        }
        get [Symbol.toStringTag]() {
          return 'Rows';
        }
      }
      expect(prettyFormat(new Rows())).toBe('Rows {\n  "a": 1,\n}');
      expect([...rows]).toEqual([['b', '2']]);
    });

    it('prints a FormData with a file the same every time', () => {
      const upload = (lastModified: number) => {
        const data = formData(['name', 'photo']);
        data.append(
          'upload',
          new File(['x'], 'file.txt', {
            lastModified,
            type: 'text/plain',
          }),
        );
        return data;
      };

      expect(prettyFormat(upload(1))).toBe(
        [
          'FormData {',
          '  "name" => "photo",',
          '  "upload" => File {',
          '    "name": "file.txt",',
          '    "size": 1,',
          '    "type": "text/plain",',
          '  },',
          '}',
        ].join('\n'),
      );
      expect(prettyFormat(upload(2))).toBe(prettyFormat(upload(1)));
      expect(prettyFormat(upload(1), {maxDepth: 1})).toBe(
        'FormData {\n  "name" => "photo",\n  "upload" => [File],\n}',
      );
    });

    it('prints a file in a FormData with a plugin', () => {
      const data = formData(['name', 'photo']);
      data.append('upload', new File(['x'], 'private.txt'));
      const redact: NewPlugin = {
        serialize: () => '<redacted>',
        test: val => val instanceof File,
      };
      const {BlobAndFile} = builtInPlugins;

      for (const plugins of [[redact], [redact, BlobAndFile]]) {
        expect(prettyFormat(data, {plugins})).toBe(
          'FormData {\n  "name" => "photo",\n  "upload" => <redacted>,\n}',
        );
      }
      expect(prettyFormat(data, {plugins: [BlobAndFile]})).toBe(
        prettyFormat(data),
      );
    });

    it('prints the properties of a class with a value that only inherits from File', () => {
      const {pairs} = makePairs([['a', Object.create(File.prototype)]]);
      Object.assign(pairs, {a: 1});
      expect(prettyFormat(pairs)).toBe('Pairs {\n  "a": 1,\n}');
    });

    it('does not print the entries of a Map with its own Symbol.toStringTag', () => {
      class Registry extends Map<string, string> {
        override get [Symbol.toStringTag]() {
          return 'Registry';
        }
      }
      expect(prettyFormat(new Registry([['a', '1']]))).toBe('Registry {}');
    });

    it.each([
      ['a key that is not a string', [[1, 'b']]],
      ['a value that is not a string', [['a', {b: 1}]]],
      ['an entry that is not a pair', [undefined]],
    ])('prints the properties of a class with %s', (_, values) => {
      const {pairs} = makePairs([['b', '2'], ...values]);
      Object.assign(pairs, {a: 1});
      expect(prettyFormat(pairs)).toBe('Pairs {\n  "a": 1,\n}');
    });

    it('prints the properties of classes that do not follow the standard', () => {
      const named = (name: string) =>
        Object.defineProperty([['b', '2']].values(), Symbol.toStringTag, {
          value: `${name} Iterator`,
        });
      class Unnamed {
        a = 1;
        entries() {
          return named('Object');
        }
        get [Symbol.iterator]() {
          return this.entries;
        }
      }
      class OtherIterator {
        a = 1;
        entries() {
          return named('OtherIterator');
        }
        *[Symbol.iterator]() {
          yield 2;
        }
        get [Symbol.toStringTag]() {
          return 'OtherIterator';
        }
      }
      expect(prettyFormat(new Unnamed())).toBe('Unnamed {\n  "a": 1,\n}');
      expect(prettyFormat(new OtherIterator())).toBe(
        'OtherIterator {\n  "a": 1,\n}',
      );
    });

    it('stops at maxWidth before a file', () => {
      const data = formData(['name', 'photo']);
      data.append('upload', new File(['x'], 'file.txt'));

      expect(prettyFormat(data, {maxWidth: 1})).toBe(
        'FormData {\n  "name" => "photo",\n  …\n}',
      );
    });

    it('prints the name of a subclass', () => {
      class Query extends URLSearchParams {}
      const val = new Query('a=1');

      expect(prettyFormat(val)).toBe('Query {\n  "a" => "1",\n}');
      expect(prettyFormat(val, {maxDepth: 0})).toBe('[Query]');
    });

    it('prints an anonymous subclass with the name of the class', () => {
      const val = new (class extends URLSearchParams {})('a=1');
      expect(prettyFormat(val)).toBe('URLSearchParams {\n  "a" => "1",\n}');
      expect(prettyFormat(val, {maxDepth: 0})).toBe('[URLSearchParams]');
    });

    it('prints a subclass with its own Symbol.toStringTag', () => {
      class Query extends URLSearchParams {
        get [Symbol.toStringTag]() {
          return 'Custom';
        }
      }
      expect(prettyFormat(new Query('a=1'))).toBe('Query {\n  "a" => "1",\n}');
    });

    it('prints the own properties of a subclass after the entries', () => {
      class Query extends URLSearchParams {
        extra = {b: 1};
      }
      const val = new Query('a=1');

      expect(prettyFormat({val})).toBe(
        [
          'Object {',
          '  "val": Query {',
          '    "a" => "1",',
          '    "extra": Object {',
          '      "b": 1,',
          '    },',
          '  },',
          '}',
        ].join('\n'),
      );
      expect(prettyFormat(val, {min: true})).toBe(
        'Query {"a" => "1", "extra": {"b": 1}}',
      );
      expect(prettyFormat(new Query(), {min: true})).toBe(
        'Query {"extra": {"b": 1}}',
      );
    });

    // The iterator of some of these only throws when it is read.
    it.each([
      ['FormData', FormData],
      ['Headers', Headers],
      ['URLSearchParams', URLSearchParams],
    ])('prints an object that only inherits from %s', (name, {prototype}) => {
      expect(prettyFormat(Object.create(prototype))).toBe(`${name} {}`);
    });

    it('prints a mock that replaces the methods of the class', () => {
      const entries = () => undefined;
      const mock = Object.create(Headers.prototype, {
        [Symbol.iterator]: {value: entries},
        entries: {value: entries},
      });
      expect(prettyFormat(mock)).toBe('Headers {}');
    });

    it.each(['entries', Symbol.iterator])(
      'prints the properties of a class whose %s getter throws',
      key => {
        class Packet {
          a = 1;
          entries() {}
          get [Symbol.toStringTag]() {
            return 'Packet';
          }
        }
        Object.defineProperty(Packet.prototype, key, {
          get() {
            throw new Error('unexpected');
          },
        });
        expect(prettyFormat(new Packet())).toBe('Packet {\n  "a": 1,\n}');
      },
    );

    it('prints the properties of an object that only looks like Headers', () => {
      const val = {a: 1, [Symbol.toStringTag]: 'Headers'};
      expect(prettyFormat(val)).toBe(
        'Object {\n  "a": 1,\n  Symbol(Symbol.toStringTag): "Headers",\n}',
      );
    });
  });

  it('prints an empty map', () => {
    const val = new Map();
    expect(prettyFormat(val)).toBe('Map {}');
  });

  it('prints a map with values', () => {
    const val = new Map();
    val.set('prop1', 'value1');
    val.set('prop2', 'value2');
    expect(prettyFormat(val)).toBe(
      'Map {\n  "prop1" => "value1",\n  "prop2" => "value2",\n}',
    );
  });

  it('prints a map with non-string keys', () => {
    const val = new Map<unknown, unknown>([
      [false, 'boolean'],
      ['false', 'string'],
      [0, 'number'],
      ['0', 'string'],
      [null, 'null'],
      ['null', 'string'],
      [undefined, 'undefined'],
      ['undefined', 'string'],
      [Symbol('description'), 'symbol'],
      ['Symbol(description)', 'string'],
      [['array', 'key'], 'array'],
      [{key: 'value'}, 'object'],
    ]);
    const expected = [
      'Map {',
      '  false => "boolean",',
      '  "false" => "string",',
      '  0 => "number",',
      '  "0" => "string",',
      '  null => "null",',
      '  "null" => "string",',
      '  undefined => "undefined",',
      '  "undefined" => "string",',
      '  Symbol(description) => "symbol",',
      '  "Symbol(description)" => "string",',
      '  Array [',
      '    "array",',
      '    "key",',
      '  ] => "array",',
      '  Object {',
      '    "key": "value",',
      '  } => "object",',
      '}',
    ].join('\n');
    expect(prettyFormat(val)).toEqual(expected);
  });

  it('prints NaN', () => {
    const val = NaN;
    expect(prettyFormat(val)).toBe('NaN');
  });

  it('prints null', () => {
    const val = null;
    expect(prettyFormat(val)).toBe('null');
  });

  it('prints a positive number', () => {
    const val = 123;
    expect(prettyFormat(val)).toBe('123');
  });

  it('prints a negative number', () => {
    const val = -123;
    expect(prettyFormat(val)).toBe('-123');
  });

  it('prints zero', () => {
    const val = 0;
    expect(prettyFormat(val)).toBe('0');
  });

  it('prints negative zero', () => {
    const val = -0;
    expect(prettyFormat(val)).toBe('-0');
  });

  it('prints a positive bigint', () => {
    const val = BigInt(123);
    expect(prettyFormat(val)).toBe('123n');
  });

  it('prints a negative bigint', () => {
    const val = BigInt(-123);
    expect(prettyFormat(val)).toBe('-123n');
  });

  it('prints zero bigint', () => {
    const val = BigInt(0);
    expect(prettyFormat(val)).toBe('0n');
  });

  it('prints negative zero bigint', () => {
    const val = BigInt(-0);
    expect(prettyFormat(val)).toBe('0n');
  });

  /* eslint-disable no-new-wrappers, unicorn/new-for-builtins */
  it('prints a Number wrapper object', () => {
    const val = new Number(123);
    expect(prettyFormat(val)).toBe('[Number: 123]');
  });

  it('prints a Number wrapper object of negative zero', () => {
    const val = new Number(-0);
    expect(prettyFormat(val)).toBe('[Number: -0]');
  });

  it('prints a String wrapper object', () => {
    const val = new String('string');
    expect(prettyFormat(val)).toBe('[String: "string"]');
  });

  it('prints a String wrapper object with escapes', () => {
    const val = new String('"-"');
    expect(prettyFormat(val)).toBe('[String: "\\"-\\""]');
  });

  it('prints a String wrapper object with {escapeString: false}', () => {
    const val = new String('"-"');
    expect(prettyFormat(val, {escapeString: false})).toBe('[String: ""-""]');
  });

  it('prints a Boolean wrapper object', () => {
    const val = new Boolean(true);
    expect(prettyFormat(val)).toBe('[Boolean: true]');
  });

  it('prints a BigInt wrapper object', () => {
    const val = Object(BigInt(123));
    expect(prettyFormat(val)).toBe('[BigInt: 123n]');
  });

  it('prints a Symbol wrapper object', () => {
    const val = Object(Symbol('symbol'));
    expect(prettyFormat(val)).toBe('[Symbol: Symbol(symbol)]');
  });
  /* eslint-enable no-new-wrappers, unicorn/new-for-builtins */

  it.each(['Number', 'String', 'Boolean', 'BigInt', 'Symbol'])(
    'prints a plain object tagged as %s as an object',
    tag => {
      const val = {[Symbol.toStringTag]: tag};
      expect(prettyFormat(val)).toBe(
        `Object {\n  Symbol(Symbol.toStringTag): "${tag}",\n}`,
      );
    },
  );

  it('prints a date', () => {
    const val = new Date(10e11);
    expect(prettyFormat(val)).toBe('2001-09-09T01:46:40.000Z');
  });

  it('prints an invalid date', () => {
    const val = new Date(Infinity);
    expect(prettyFormat(val)).toBe('Date { NaN }');
  });

  it('prints an empty object', () => {
    const val = {};
    expect(prettyFormat(val)).toBe('Object {}');
  });

  it('prints an object with properties', () => {
    const val = {prop1: 'value1', prop2: 'value2'};
    expect(prettyFormat(val)).toBe(
      'Object {\n  "prop1": "value1",\n  "prop2": "value2",\n}',
    );
  });

  it('prints an object with properties and symbols', () => {
    const val: any = {};
    val[Symbol('symbol1')] = 'value2';
    val[Symbol('symbol2')] = 'value3';
    val.prop = 'value1';
    expect(prettyFormat(val)).toBe(
      'Object {\n  "prop": "value1",\n  Symbol(symbol1): "value2",\n  Symbol(symbol2): "value3",\n}',
    );
  });

  it('prints an object without non-enumerable properties which have string key', () => {
    const val: unknown = {
      enumerable: true,
    };
    const key = 'non-enumerable';
    Object.defineProperty(val, key, {
      enumerable: false,
      value: false,
    });
    expect(prettyFormat(val)).toBe('Object {\n  "enumerable": true,\n}');
  });

  it('prints an object without non-enumerable properties which have symbol key', () => {
    const val: unknown = {
      enumerable: true,
    };
    const key = Symbol('non-enumerable');
    Object.defineProperty(val, key, {
      enumerable: false,
      value: false,
    });
    expect(prettyFormat(val)).toBe('Object {\n  "enumerable": true,\n}');
  });

  it('prints an object with sorted properties', () => {
    // eslint-disable-next-line sort-keys
    const val = {b: 1, a: 2};
    expect(prettyFormat(val)).toBe('Object {\n  "a": 2,\n  "b": 1,\n}');
  });

  it('prints an object with keys in their original order with the appropriate comparing function', () => {
    // eslint-disable-next-line sort-keys
    const val = {b: 1, a: 2};
    const compareKeys = () => 0;
    expect(prettyFormat(val, {compareKeys})).toBe(
      'Object {\n  "b": 1,\n  "a": 2,\n}',
    );
  });

  it('prints an object with keys in their original order with compareKeys set to null', () => {
    // eslint-disable-next-line sort-keys
    const val = {b: 1, a: 2};
    expect(prettyFormat(val, {compareKeys: null})).toBe(
      'Object {\n  "b": 1,\n  "a": 2,\n}',
    );
  });

  it('prints an object with keys sorted in reverse order', () => {
    const val = {a: 1, b: 2};
    const compareKeys = (a: string, b: string) => (a > b ? -1 : 1);
    expect(prettyFormat(val, {compareKeys})).toBe(
      'Object {\n  "b": 2,\n  "a": 1,\n}',
    );
  });

  it('prints regular expressions from constructors', () => {
    // eslint-disable-next-line prefer-regex-literals
    const val = new RegExp('regexp');
    expect(prettyFormat(val)).toBe('/regexp/');
  });

  it('prints regular expressions from literals', () => {
    const val = /regexp/gi;
    expect(prettyFormat(val)).toBe('/regexp/gi');
  });

  it('prints regular expressions {escapeRegex: false}', () => {
    const val = /regexp\d/gi;
    expect(prettyFormat(val)).toBe('/regexp\\d/gi');
  });

  it('prints regular expressions {escapeRegex: true}', () => {
    const val = /regexp\d/gi;
    expect(prettyFormat(val, {escapeRegex: true})).toBe('/regexp\\\\d/gi');
  });

  it('escapes regular expressions nested inside object', () => {
    const obj = {test: /regexp\d/gi};
    expect(prettyFormat(obj, {escapeRegex: true})).toBe(
      'Object {\n  "test": /regexp\\\\d/gi,\n}',
    );
  });

  it('prints an empty set', () => {
    const val = new Set();
    expect(prettyFormat(val)).toBe('Set {}');
  });

  it('prints a set with values', () => {
    const val = new Set();
    val.add('value1');
    val.add('value2');
    expect(prettyFormat(val)).toBe('Set {\n  "value1",\n  "value2",\n}');
  });

  it('prints a string', () => {
    const val = 'string';
    expect(prettyFormat(val)).toBe('"string"');
  });

  it('prints and escape a string', () => {
    const val = '"\'\\';
    expect(prettyFormat(val)).toBe('"\\"\'\\\\"');
  });

  it("doesn't escape string with {escapeString: false}", () => {
    const val = '"\'\\n';
    expect(prettyFormat(val, {escapeString: false})).toBe('""\'\\n"');
  });

  it('prints a string with escapes', () => {
    expect(prettyFormat('"-"')).toBe('"\\"-\\""');
    expect(prettyFormat('\\ \\\\')).toBe('"\\\\ \\\\\\\\"');
  });

  it('prints a multiline string', () => {
    const val = ['line 1', 'line 2', 'line 3'].join('\n');
    expect(prettyFormat(val)).toBe(`"${val}"`);
  });

  it('prints a multiline string as value of object property', () => {
    const polyline = {
      props: {
        id: 'J',
        points: ['0.5,0.460', '0.5,0.875', '0.25,0.875'].join('\n'),
      },
      type: 'polyline',
    };
    const val = {
      props: {
        children: polyline,
      },
      type: 'svg',
    };
    expect(prettyFormat(val)).toEqual(
      [
        'Object {',
        '  "props": Object {',
        '    "children": Object {',
        '      "props": Object {',
        '        "id": "J",',
        '        "points": "0.5,0.460',
        '0.5,0.875',
        '0.25,0.875",',
        '      },',
        '      "type": "polyline",',
        '    },',
        '  },',
        '  "type": "svg",',
        '}',
      ].join('\n'),
    );
  });

  it('prints a symbol', () => {
    const val = Symbol('symbol');
    expect(prettyFormat(val)).toBe('Symbol(symbol)');
  });

  it('prints undefined', () => {
    const val = undefined;
    expect(prettyFormat(val)).toBe('undefined');
  });

  it('prints a WeakMap', () => {
    const val = new WeakMap();
    expect(prettyFormat(val)).toBe('WeakMap {}');
  });

  it('prints a WeakSet', () => {
    const val = new WeakSet();
    expect(prettyFormat(val)).toBe('WeakSet {}');
  });

  it('prints a Promise', () => {
    const val = Promise.resolve();
    expect(prettyFormat(val)).toBe('Promise {}');
  });

  it('prints deeply nested objects', () => {
    const val = {prop: {prop: {prop: 'value'}}};
    expect(prettyFormat(val)).toBe(
      'Object {\n  "prop": Object {\n    "prop": Object {\n      "prop": "value",\n    },\n  },\n}',
    );
  });

  it('prints circular references', () => {
    const val: any = {};
    val.prop = val;
    expect(prettyFormat(val)).toBe('Object {\n  "prop": [Circular],\n}');
  });

  it('prints parallel references', () => {
    const inner = {};
    const val = {prop1: inner, prop2: inner};
    expect(prettyFormat(val)).toBe(
      'Object {\n  "prop1": Object {},\n  "prop2": Object {},\n}',
    );
  });

  it('prints a `window` defined after the module loads as its constructor name', () => {
    const scope = globalThis as {window?: unknown};
    scope.window = {location: {}};
    try {
      expect(prettyFormat({nested: scope.window})).toBe(
        'Object {\n  "nested": [Object],\n}',
      );
    } finally {
      delete scope.window;
    }
  });

  describe('indent option', () => {
    const val = [
      {
        id: '8658c1d0-9eda-4a90-95e1-8001e8eb6036',
        text: 'Add alternative serialize API for pretty-format plugins',
        type: 'ADD_TODO',
      },
      {
        id: '8658c1d0-9eda-4a90-95e1-8001e8eb6036',
        type: 'TOGGLE_TODO',
      },
    ];
    const expected = [
      'Array [',
      '  Object {',
      '    "id": "8658c1d0-9eda-4a90-95e1-8001e8eb6036",',
      '    "text": "Add alternative serialize API for pretty-format plugins",',
      '    "type": "ADD_TODO",',
      '  },',
      '  Object {',
      '    "id": "8658c1d0-9eda-4a90-95e1-8001e8eb6036",',
      '    "type": "TOGGLE_TODO",',
      '  },',
      ']',
    ].join('\n');
    test('default implicit: 2 spaces', () => {
      expect(prettyFormat(val)).toEqual(expected);
    });
    test('default explicit: 2 spaces', () => {
      expect(prettyFormat(val, {indent: 2})).toEqual(expected);
    });

    // Tests assume that no strings in val contain multiple adjacent spaces!
    test('non-default: 0 spaces', () => {
      const indent = 0;
      expect(prettyFormat(val, {indent})).toEqual(
        expected.replaceAll(/ {2}/g, ' '.repeat(indent)),
      );
    });
    test('non-default: 4 spaces', () => {
      const indent = 4;
      expect(prettyFormat(val, {indent})).toEqual(
        expected.replaceAll(/ {2}/g, ' '.repeat(indent)),
      );
    });
  });

  it('can omit basic prototypes', () => {
    const val = {
      deeply: {nested: {object: {}}},
      'empty array': {},
      'empty object': {},
      'nested array': [[[]]],
      'typed array': new Uint8Array(),
    };
    expect(prettyFormat(val, {maxDepth: 2, printBasicPrototype: false})).toBe(
      [
        '{',
        '  "deeply": {',
        '    "nested": [Object],',
        '  },',
        '  "empty array": {},',
        '  "empty object": {},',
        '  "nested array": [',
        '    [Array],',
        '  ],',
        '  "typed array": Uint8Array [],',
        '}',
      ].join('\n'),
    );
  });

  describe('maxWidth option', () => {
    it('applies to arrays', () => {
      const val = Array.from({length: 1_000_000}, () => 'x');
      expect(prettyFormat(val, {maxWidth: 5})).toEqual(
        [
          'Array [',
          '  "x",',
          '  "x",',
          '  "x",',
          '  "x",',
          '  "x",',
          '  …',
          ']',
        ].join('\n'),
      );
    });

    it('applies to sets', () => {
      const val = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 0]);
      expect(prettyFormat(val, {maxWidth: 5})).toEqual(
        ['Set {', '  1,', '  2,', '  3,', '  4,', '  5,', '  …', '}'].join(
          '\n',
        ),
      );
    });

    it('applies to maps', () => {
      const val = new Map();
      val.set('a', 1);
      val.set('b', 2);
      val.set('c', 3);
      val.set('d', 4);
      val.set('e', 5);
      val.set('f', 6);
      val.set('g', 7);
      val.set('h', 8);
      val.set('i', 9);
      val.set('j', 10);
      expect(prettyFormat(val, {maxWidth: 5})).toEqual(
        [
          'Map {',
          '  "a" => 1,',
          '  "b" => 2,',
          '  "c" => 3,',
          '  "d" => 4,',
          '  "e" => 5,',
          '  …',
          '}',
        ].join('\n'),
      );
    });

    it('applies to objects', () => {
      const val = {a: 1, b: 2, c: 3, d: 4, e: 5, f: 6};
      expect(prettyFormat(val, {maxWidth: 5})).toEqual(
        [
          'Object {',
          '  "a": 1,',
          '  "b": 2,',
          '  "c": 3,',
          '  "d": 4,',
          '  "e": 5,',
          '  …',
          '}',
        ].join('\n'),
      );
      expect(prettyFormat(val, {maxWidth: 0})).toEqual(
        ['Object {', '  …', '}'].join('\n'),
      );
      expect(prettyFormat({a: 1}, {maxWidth: 1})).toEqual(
        ['Object {', '  "a": 1,', '}'].join('\n'),
      );
      expect(prettyFormat(val, {maxWidth: 2, min: true})).toBe(
        '{"a": 1, "b": 2, …}',
      );
    });
  });

  it('can customize the max depth', () => {
    const val = [
      {
        'arguments empty': returnArguments(),
        'arguments non-empty': returnArguments('arg'),
        'array literal empty': [],
        'array literal non-empty': ['item'],
        'extended array empty': new MyArray(),
        'map empty': new Map(),
        'map non-empty': new Map([['name', 'value']]),
        'object literal empty': {},
        'object literal non-empty': {name: 'value'},
        // @ts-expect-error
        'object with constructor': new MyObject('value'),
        'object without constructor': Object.create(null),
        'set empty': new Set(),
        'set non-empty': new Set(['value']),
      },
    ];
    expect(prettyFormat(val, {maxDepth: 2})).toEqual(
      [
        'Array [',
        '  Object {',
        '    "arguments empty": [Arguments],',
        '    "arguments non-empty": [Arguments],',
        '    "array literal empty": [Array],',
        '    "array literal non-empty": [Array],',
        '    "extended array empty": [MyArray],',
        '    "map empty": [Map],',
        '    "map non-empty": [Map],',
        '    "object literal empty": [Object],',
        '    "object literal non-empty": [Object],',
        '    "object with constructor": [MyObject],',
        '    "object without constructor": [Object],',
        '    "set empty": [Set],',
        '    "set non-empty": [Set],',
        '  },',
        ']',
      ].join('\n'),
    );
  });

  it('throws on invalid options', () => {
    expect(() => {
      // @ts-expect-error: Testing runtime error
      prettyFormat({}, {invalidOption: true});
    }).toThrow('Unknown option "invalidOption".');
  });

  it('supports plugins', () => {
    class Foo {}

    expect(
      prettyFormat(new Foo(), {
        plugins: [
          {
            print: () => 'class Foo',
            test(object) {
              return object.constructor.name === 'Foo';
            },
          },
        ],
      }),
    ).toBe('class Foo');
  });

  it('supports plugins that return empty string', () => {
    const val = {
      payload: '',
    };
    const options = {
      plugins: [
        {
          print(val: any) {
            return val.payload;
          },
          test(val: any) {
            return val && typeof val.payload === 'string';
          },
        },
      ],
    };
    expect(prettyFormat(val, options)).toBe('');
  });

  it('uses a plugin that is added to the same array between calls', () => {
    const plugins: Array<NewPlugin> = [];
    expect(prettyFormat(['a'], {min: true, plugins})).toBe('["a"]');

    plugins.push({
      serialize: val => `<${val}>`,
      test: val => typeof val === 'string',
    });
    expect(prettyFormat(['a'], {min: true, plugins})).toBe('[<a>]');
  });

  it.each([
    {$$typeof: Symbol.for('react.test.json'), type: 'div'},
    {'@@__IMMUTABLE_ITERABLE__@@': true},
    {'@@__IMMUTABLE_RECORD__@@': true},
    {[Symbol.toStringTag]: 'Blob', size: 1, type: 'text/plain'},
    {attributes: [], childNodes: [], nodeType: 1, tagName: 'custom-element'},
    {$$typeof: Symbol.for('react.test.json'), __proto__: null, type: 'div'},
    {'@@__IMMUTABLE_ITERABLE__@@': true, __proto__: null},
    {'@@__IMMUTABLE_RECORD__@@': true, __proto__: null},
    {
      __proto__: null,
      [Symbol.toStringTag]: 'Blob',
      size: 1,
      type: 'text/plain',
    },
  ])('finds the built-in plugin for a plain object: %j', val => {
    const matchingPlugins = Object.values(builtInPlugins).filter(plugin =>
      plugin.test(val),
    );
    expect(matchingPlugins).toHaveLength(1);

    const serialize = jest
      .spyOn(matchingPlugins[0] as NewPlugin, 'serialize')
      .mockReturnValue('serialized');
    try {
      expect(prettyFormat(val, {plugins: matchingPlugins})).toBe('serialized');
    } finally {
      serialize.mockRestore();
    }
  });

  it('throws if plugin does not return a string', () => {
    const val = 123;
    const options: PrettyFormatOptions = {
      plugins: [
        {
          // @ts-expect-error: Testing runtime error
          print(val: unknown) {
            return val;
          },
          test() {
            return true;
          },
        },
      ],
    };
    expect(() => {
      prettyFormat(val, options);
    }).toThrow(
      'Plugin must return type "string" but instead returned "number".',
    );
  });

  it('throws PrettyFormatPluginError if test throws an error', () => {
    expect.hasAssertions();
    const options = {
      plugins: [
        {
          print: () => '',
          test() {
            throw new Error('Where is the error?');
          },
        },
      ],
    };

    try {
      prettyFormat('', options);
    } catch (error: any) {
      expect(error.name).toBe('PrettyFormatPluginError');
    }
  });

  it('throws PrettyFormatPluginError if print throws an error', () => {
    expect.hasAssertions();
    const options = {
      plugins: [
        {
          print: () => {
            throw new Error('Where is the error?');
          },
          test: () => true,
        },
      ],
    };

    try {
      prettyFormat('', options);
    } catch (error: any) {
      expect(error.name).toBe('PrettyFormatPluginError');
    }
  });

  it('throws PrettyFormatPluginError if serialize throws an error', () => {
    expect.hasAssertions();
    const options = {
      plugins: [
        {
          serialize: () => {
            throw new Error('Where is the error?');
          },
          test: () => true,
        },
      ],
    };

    try {
      prettyFormat('', options);
    } catch (error: any) {
      expect(error.name).toBe('PrettyFormatPluginError');
    }
  });

  it('supports plugins with deeply nested arrays (#24)', () => {
    const val = [
      [1, 2],
      [3, 4],
    ];
    expect(
      prettyFormat(val, {
        plugins: [
          {
            print(val: unknown, print: any) {
              return (val as Array<unknown>)
                .map(item => print(item))
                .join(' - ');
            },
            test(val: unknown) {
              return Array.isArray(val);
            },
          },
        ],
      }),
    ).toBe('1 - 2 - 3 - 4');
  });

  it('should call plugins on nested basic values', () => {
    const val = {prop: 42};
    expect(
      prettyFormat(val, {
        plugins: [
          {
            print(_val, _print) {
              return '[called]';
            },
            test(val) {
              return typeof val === 'string' || typeof val === 'number';
            },
          },
        ],
      }),
    ).toBe('Object {\n  [called]: [called],\n}');
  });

  it('prints objects with no constructor', () => {
    expect(prettyFormat(Object.create(null))).toBe('Object {}');
  });

  it('prints identity-obj-proxy with string constructor', () => {
    const val = Object.create(null);
    val.constructor = 'constructor'; // mock the mock object :)
    const expected = [
      'Object {', // Object instead of undefined
      '  "constructor": "constructor",',
      '}',
    ].join('\n');
    expect(prettyFormat(val)).toEqual(expected);
  });

  it('calls toJSON and prints its return value', () => {
    expect(
      prettyFormat({
        toJSON: () => ({value: false}),
        value: true,
      }),
    ).toBe('Object {\n  "value": false,\n}');
  });

  it('calls toJSON and prints an internal representation.', () => {
    expect(
      prettyFormat({
        toJSON: () => '[Internal Object]',
        value: true,
      }),
    ).toBe('"[Internal Object]"');
  });

  it('calls toJSON only on functions', () => {
    expect(
      prettyFormat({
        toJSON: false,
        value: true,
      }),
    ).toBe('Object {\n  "toJSON": false,\n  "value": true,\n}');
  });

  it('does not call toJSON recursively', () => {
    expect(
      prettyFormat({
        toJSON: () => ({toJSON: () => ({value: true})}),
        value: false,
      }),
    ).toBe('Object {\n  "toJSON": [Function toJSON],\n}');
  });

  it('calls toJSON on Sets', () => {
    const set = new Set([1]);
    (set as any).toJSON = () => 'map';
    expect(prettyFormat(set)).toBe('"map"');
  });

  it('disables toJSON calls through options', () => {
    const value = {apple: 'banana', toJSON: jest.fn(() => '1')};
    const name = value.toJSON.name || 'anonymous';
    const set = new Set([value]);
    (set as any).toJSON = jest.fn(() => 'map');
    expect(
      prettyFormat(set, {
        callToJSON: false,
      }),
    ).toBe(
      `Set {\n  Object {\n    "apple": "banana",\n    "toJSON": [Function ${name}],\n  },\n}`,
    );
    expect((set as any).toJSON).not.toHaveBeenCalled();
    expect(value.toJSON).not.toHaveBeenCalled();
  });

  describe('min', () => {
    it('prints some basic values in min mode', () => {
      const val = {
        boolean: [false, true],
        null: null,
        number: [0, -0, 123, -123, Infinity, -Infinity, NaN],
        string: ['', 'non-empty'],
        undefined,
      };
      expect(
        prettyFormat(val, {
          min: true,
        }),
      ).toBe(
        `{${[
          '"boolean": [false, true]',
          '"null": null',
          '"number": [0, -0, 123, -123, Infinity, -Infinity, NaN]',
          '"string": ["", "non-empty"]',
          '"undefined": undefined',
        ].join(', ')}}`,
      );
    });

    it('prints some complex values in min mode', () => {
      const val = {
        'arguments empty': returnArguments(),
        'arguments non-empty': returnArguments('arg'),
        'array literal empty': [],
        'array literal non-empty': ['item'],
        'extended array empty': new MyArray(),
        'map empty': new Map(),
        'map non-empty': new Map([['name', 'value']]),
        'object literal empty': {},
        'object literal non-empty': {name: 'value'},
        // @ts-expect-error
        'object with constructor': new MyObject('value'),
        'object without constructor': Object.create(null),
        'set empty': new Set(),
        'set non-empty': new Set(['value']),
      };
      expect(
        prettyFormat(val, {
          min: true,
        }),
      ).toBe(
        `{${[
          '"arguments empty": []',
          '"arguments non-empty": ["arg"]',
          '"array literal empty": []',
          '"array literal non-empty": ["item"]',
          '"extended array empty": []',
          '"map empty": Map {}',
          '"map non-empty": Map {"name" => "value"}',
          '"object literal empty": {}',
          '"object literal non-empty": {"name": "value"}',
          '"object with constructor": {"name": "value"}',
          '"object without constructor": {}',
          '"set empty": Set {}',
          '"set non-empty": Set {"value"}',
        ].join(', ')}}`,
      );
    });

    it('does not allow indent !== 0 in min mode', () => {
      expect(() => {
        prettyFormat(1, {indent: 1, min: true});
      }).toThrow('Options "min" and "indent" cannot be used together.');
    });
  });
});
