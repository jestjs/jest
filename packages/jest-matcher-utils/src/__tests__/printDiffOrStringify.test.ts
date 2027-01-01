/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {alignedAnsiStyleSerializer} from '@jest/test-utils';
import {INVERTED_COLOR, printDiffOrStringify} from '../index';

expect.addSnapshotSerializer(alignedAnsiStyleSerializer);

describe('printDiffOrStringify', () => {
  const testDiffOrStringify = (expected: unknown, received: unknown): string =>
    printDiffOrStringify(expected, received, 'Expected', 'Received', true);

  describe('arrays that differ only in non-index properties', () => {
    test('shows the properties', () => {
      const symbol = Symbol('foo');
      const expected = {a: Object.assign([1], {foo: 1})};
      const received = {a: Object.assign([1], {foo: 2, [symbol]: [3]})};
      expect(testDiffOrStringify(expected, received)).toMatchSnapshot();
    });

    test('supports circular references', () => {
      const expected: Array<unknown> = [];
      expected.push(expected);
      const received: Array<unknown> = Object.assign([], {foo: 1});
      received.push(received);
      expect(testDiffOrStringify(expected, received)).toMatchSnapshot();
    });

    test('does not report values that match an asymmetric matcher', () => {
      const expected = {
        a: Object.assign([1], {bar: expect.any(Number), foo: 1}),
        id: expect.any(Number),
      };
      const received = {a: Object.assign([1], {bar: 5, foo: 2}), id: 5};
      expect(testDiffOrStringify(expected, received)).toMatchSnapshot();
      expect(received.a.bar).toBe(5);
    });

    test('reports the same string when the properties do not differ either', () => {
      const value = () => Object.assign([Symbol('a')], {foo: 1});
      expect(testDiffOrStringify(value(), value())).toContain(
        'serializes to the same string',
      );
    });
  });

  test('expected is empty and received is single line', () => {
    const expected = '';
    const received = 'single line';
    expect(testDiffOrStringify(expected, received)).toMatchSnapshot();
  });

  test('expected is multi line and received is empty', () => {
    const expected = 'multi\nline';
    const received = '';
    expect(testDiffOrStringify(expected, received)).toMatchSnapshot();
  });

  test('expected and received are single line with multiple changes', () => {
    const expected = 'delete common expected common prev';
    const received = 'insert common received common next';
    expect(testDiffOrStringify(expected, received)).toMatchSnapshot();
  });

  test('expected and received are multi line with trailing spaces', () => {
    const expected = 'delete \ncommon expected common\nprev ';
    const received = 'insert \ncommon received common\nnext ';
    expect(testDiffOrStringify(expected, received)).toMatchSnapshot();
  });

  test('has no common after clean up chaff multiline', () => {
    const expected = 'delete\ntwo';
    const received = 'insert\n2';
    expect(testDiffOrStringify(expected, received)).toMatchSnapshot();
  });

  test('has no common after clean up chaff one-line', () => {
    const expected = 'delete';
    const received = 'insert';
    expect(testDiffOrStringify(expected, received)).toMatchSnapshot();
  });

  test('object contain readonly symbol key object', () => {
    const expected = {b: 2};
    const received = {b: 1};
    const symbolKey = Symbol.for('key');
    Object.defineProperty(expected, symbolKey, {
      configurable: true,
      enumerable: true,
      value: {
        a: 1,
      },
      writable: false,
    });
    Object.defineProperty(received, symbolKey, {
      configurable: true,
      enumerable: true,
      value: {
        a: 1,
      },
      writable: false,
    });
    expect(testDiffOrStringify(expected, received)).toMatchSnapshot();
  });

  describe('MAX_DIFF_STRING_LENGTH', () => {
    const lessChange = INVERTED_COLOR('single ');
    const less = 'single line';
    const more = `multi line${'\n123456789'.repeat(2000)}`; // 10 + 20K chars

    test('both are less', () => {
      const difference = testDiffOrStringify('multi\nline', less);

      expect(difference).toMatch('- multi');
      expect(difference).toMatch('- line');

      // diffStringsUnified has substring change
      expect(difference).not.toMatch('+ single line');
      expect(difference).toMatch(lessChange);
    });

    test('expected is more', () => {
      const difference = testDiffOrStringify(more, less);

      expect(difference).toMatch('- multi line');
      expect(difference).toMatch('+ single line');

      // diffLinesUnified does not have substring change
      expect(difference).not.toMatch(lessChange);
    });

    test('received is more', () => {
      const difference = testDiffOrStringify(less, more);

      expect(difference).toMatch('- single line');
      expect(difference).toMatch('+ multi line');

      // diffLinesUnified does not have substring change
      expect(difference).not.toMatch(lessChange);
    });
  });

  describe('asymmetricMatcher', () => {
    test('minimal test', () => {
      const expected = {a: expect.any(Number), b: 2};
      const received = {a: 1, b: 1};
      expect(testDiffOrStringify(expected, received)).toMatchSnapshot();
    });

    test('jest asymmetricMatcher', () => {
      const expected = {
        a: expect.any(Number),
        b: expect.anything(),
        c: expect.arrayContaining([1, 3]),
        d: 'jest is awesome',
        e: 'jest is awesome',
        f: {
          a: new Date(),
          b: 'jest is awesome',
        },
        g: true,
        [Symbol.for('h')]: 'jest is awesome',
      };
      const received = {
        a: 1,
        b: 'anything',
        c: [1, 2, 3],
        d: expect.stringContaining('jest'),
        e: expect.stringMatching(/^jest/),
        f: expect.objectContaining({
          a: expect.any(Date),
        }),
        g: false,
        [Symbol.for('h')]: expect.any(String),
      };

      expect(testDiffOrStringify(expected, received)).toMatchSnapshot();
    });

    test('asymmetricMatcher that reads a private field', () => {
      class Box {
        #content: number;
        constructor(content: number) {
          this.#content = content;
        }
        getContent() {
          return this.#content;
        }
      }
      const boxOfOne = {
        $$typeof: Symbol.for('jest.asymmetricMatcher'),
        asymmetricMatch: (value: Box) => value.getContent() === 1,
        toAsymmetricMatcher: () => 'BoxOfOne',
      };

      const difference = testDiffOrStringify(
        {box: boxOfOne, id: 1},
        {box: new Box(1), id: 2},
      );

      expect(difference).toContain('  "box": BoxOfOne');
    });

    test('custom asymmetricMatcher', () => {
      expect.extend({
        equal5(received: unknown) {
          if (received === 5)
            return {
              message: () => `expected ${received} not to be 5`,
              pass: true,
            };
          return {
            message: () => `expected ${received} to be 5`,
            pass: false,
          };
        },
      });
      const expected = {
        a: expect.equal5(),
        b: false,
      };
      const received = {
        a: 5,
        b: true,
      };

      expect(testDiffOrStringify(expected, received)).toMatchSnapshot();
    });

    test('asymmetricMatcher with getMismatchMessage', () => {
      const isFive = {
        $$typeof: Symbol.for('jest.asymmetricMatcher'),
        asymmetricMatch: (other: unknown) => other === 5,
        getMismatchMessage: (other: unknown) =>
          `expected ${String(other)}\n  to be \u001B[1m5\u001B[22m \u009B31m(see \u001B]8;;https://jestjs.io\u0007docs\u001B]8;;\u0007)\u009B39m`,
        toAsymmetricMatcher: () => 'isFive<>',
        toString: () => 'isFive',
      };
      const expected = {a: isFive, b: isFive, c: 6};
      const received = {a: 4, b: 5, c: isFive};

      expect(testDiffOrStringify(expected, received)).toMatchSnapshot();
    });

    test.each([
      ['line breaks', 'a\rb\r\nc\nd\u2028e\u2029f', 'a b c d e f'],
      ['a message at the limit', 'x'.repeat(120), 'x'.repeat(120)],
      ['a long message', 'x'.repeat(121), `${'x'.repeat(120)}…`],
      [
        'a surrogate pair at the limit',
        `${'x'.repeat(119)}😀y`,
        `${'x'.repeat(119)}…`,
      ],
    ])('getMismatchMessage with %s', (_, message, printed) => {
      const matcher = {
        $$typeof: Symbol.for('jest.asymmetricMatcher'),
        asymmetricMatch: () => false,
        getMismatchMessage: () => message,
        toAsymmetricMatcher: () => 'never<>',
      };

      expect(testDiffOrStringify({a: matcher}, {a: 4})).toContain(
        `"a": never<> (${printed}),`,
      );
    });

    test('getMismatchMessage of an object without $$typeof', () => {
      const isFive = {
        asymmetricMatch: (other: unknown) => other === 5,
        getMismatchMessage: (other: unknown) =>
          `expected ${String(other)} to be 5`,
        sample: 5,
        toAsymmetricMatcher: () => 'isFive<>',
      };

      expect(testDiffOrStringify({a: isFive}, {a: 4})).toMatchSnapshot();
    });

    test('nested object', () => {
      const expected = {
        a: 1,
        b: {
          a: 1,
          b: expect.any(Number),
        },
        c: 2,
      };
      const received = {
        a: expect.any(Number),
        b: {
          a: 1,
          b: 2,
        },
        c: 1,
      };
      expect(testDiffOrStringify(expected, received)).toMatchSnapshot();
    });

    test('array', () => {
      const expected: Array<unknown> = [1, expect.any(Number), 3];
      const received: Array<unknown> = [1, 2, 2];
      expect(testDiffOrStringify(expected, received)).toMatchSnapshot();
    });

    test('object in array', () => {
      const expected: Array<unknown> = [1, {a: 1, b: expect.any(Number)}, 3];
      const received: Array<unknown> = [1, {a: 1, b: 2}, 2];
      expect(testDiffOrStringify(expected, received)).toMatchSnapshot();
    });

    test('map', () => {
      const expected = new Map<string, unknown>([
        ['a', 1],
        ['b', expect.any(Number)],
        ['c', 3],
      ]);
      const received = new Map<string, unknown>([
        ['a', 1],
        ['b', 2],
        ['c', 2],
      ]);
      expect(testDiffOrStringify(expected, received)).toMatchSnapshot();
    });

    test('circular object', () => {
      const expected: any = {
        b: expect.any(Number),
        c: 3,
      };
      expected.a = expected;
      const received: any = {
        b: 2,
        c: 2,
      };
      received.a = received;
      expect(testDiffOrStringify(expected, received)).toMatchSnapshot();
    });

    test('transitive circular', () => {
      const expected: unknown = {
        a: 3,
      };
      expected.nested = {b: expect.any(Number), parent: expected};
      const received: any = {
        a: 2,
      };
      received.nested = {b: 2, parent: received};
      expect(testDiffOrStringify(expected, received)).toMatchSnapshot();
    });

    test('circular array', () => {
      const expected: Array<unknown> = [1, expect.any(Number), 3];
      expected.push(expected);
      const received: Array<unknown> = [1, 2, 2];
      received.push(received);
      expect(testDiffOrStringify(expected, received)).toMatchSnapshot();
    });

    test('circular map', () => {
      const expected = new Map<string, unknown>([
        ['a', 1],
        ['b', expect.any(Number)],
        ['c', 3],
      ]);
      expected.set('circular', expected);
      const received = new Map<string, unknown>([
        ['a', 1],
        ['b', 2],
        ['c', 2],
      ]);
      received.set('circular', received);
      expect(testDiffOrStringify(expected, received)).toMatchSnapshot();
    });
  });

  describe('getters', () => {
    test('handles self-referential getters without infinite recursion', () => {
      class TestClass {
        constructor(public value: string) {}

        get selfRef() {
          return new TestClass(`${this.value}_ref`);
        }
      }

      const expected = new TestClass('hello');
      const received = new TestClass('world');

      expect(testDiffOrStringify(expected, received)).toMatchSnapshot();
    });
  });

  describe('built-in objects with internal slots', () => {
    /* eslint-disable no-new-wrappers, unicorn/new-for-builtins */
    test('does not throw on ArrayBuffer', () => {
      expect(() =>
        testDiffOrStringify(
          new Uint8Array([1]).buffer,
          new Uint8Array([2]).buffer,
        ),
      ).not.toThrow();
    });

    test('does not throw on DataView', () => {
      expect(() =>
        testDiffOrStringify({x: 1}, new DataView(new ArrayBuffer(1))),
      ).not.toThrow();
    });

    test('does not throw on generator', () => {
      expect(() =>
        testDiffOrStringify({x: 1}, (function* () {})()),
      ).not.toThrow();
    });

    test('does not throw on Map with boxed Number', () => {
      expect(() =>
        testDiffOrStringify(
          new Map([
            ['n', new Number(0)],
            ['k', 1],
          ]),
          new Map([
            ['n', new Number(0)],
            ['k', 2],
          ]),
        ),
      ).not.toThrow();
    });

    test('does not write matching asymmetric matchers to them', () => {
      const received = Object.assign(new Number(1), {property: 'a'});

      testDiffOrStringify(
        Object.assign(new Number(2), {property: expect.any(String)}),
        received,
      );

      expect(received.property).toBe('a');
    });

    test('does not throw on boxed String with a matching asymmetric matcher', () => {
      expect(() =>
        testDiffOrStringify({0: expect.any(String), 1: 'b'}, new String('ab')),
      ).not.toThrow();
    });
    /* eslint-enable no-new-wrappers, unicorn/new-for-builtins */
  });
});
