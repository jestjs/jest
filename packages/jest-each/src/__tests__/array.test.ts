/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 */

import pretty from 'pretty-format';
import each from '../';

const noop = () => {};
const expectFunction = expect.any(Function);

const get = <T>(object: T, lensPath: Array<string>): T =>
  lensPath.reduce((acc, key) => acc[key], object);

const getGlobalTestMocks = () => {
  const globals: any = {
    describe: jest.fn(),
    fdescribe: jest.fn(),
    fit: jest.fn(),
    it: jest.fn(),
    test: jest.fn(),
    xdescribe: jest.fn(),
    xit: jest.fn(),
    xtest: jest.fn(),
  };
  globals.test.only = jest.fn();
  globals.test.skip = jest.fn();
  globals.test.concurrent = jest.fn();
  globals.test.concurrent.only = jest.fn();
  globals.test.concurrent.skip = jest.fn();
  globals.it.only = jest.fn();
  globals.it.skip = jest.fn();
  globals.describe.only = jest.fn();
  globals.describe.skip = jest.fn();
  return globals;
};

describe('jest-each', () => {
  test('reads getters once and respects toJSON in %j titles', () => {
    let reads = 0;
    const row = {
      get id() {
        return ++reads;
      },
    };
    const cyclic: Record<string, unknown> = {toJSON: () => 'ok'};
    cyclic.self = cyclic;
    const shared = {value: 1n};
    const globals = getGlobalTestMocks();
    each
      .withGlobal(globals)([[row, cyclic, [shared, shared]]])
      .test('%j %j %j', noop);

    expect(globals.test).toHaveBeenCalledWith(
      '{"id":1} "ok" [{"value":"1n"},{"value":"1n"}]',
      expectFunction,
      undefined,
    );
    expect(reads).toBe(1);
  });

  test('stops at a cycle in %j but reports errors from toJSON', () => {
    const invalid = {
      toJSON() {
        throw new TypeError('Converting circular structure to JSON');
      },
    };
    const cyclic: Array<unknown> = [];
    cyclic.push(cyclic, invalid);
    const globals = getGlobalTestMocks();
    const register = each.withGlobal(globals);

    register([[cyclic], [{toJSON: () => cyclic}]]).test('%j', noop);
    expect(globals.test).toHaveBeenCalledTimes(2);
    expect(globals.test.mock.calls[0][0]).toBe('[Circular]');
    expect(globals.test.mock.calls[1][0]).toBe('[Circular]');

    register([[invalid]]).test('%j', noop);
    expect(globals.test.mock.calls[2][1]).toThrow(
      'Converting circular structure to JSON',
    );
  });

  for (const keyPath of [
    ['test'],
    ['test', 'concurrent'],
    ['test', 'concurrent', 'only'],
    ['test', 'concurrent', 'skip'],
    ['test', 'only'],
    ['it'],
    ['fit'],
    ['it', 'only'],
    ['describe'],
    ['fdescribe'],
    ['describe', 'only'],
  ]) {
    describe(`.${keyPath.join('.')}`, () => {
      test('throws an error when not called with an array', () => {
        const globalTestMocks = getGlobalTestMocks();
        const eachObject = each.withGlobal(globalTestMocks)(undefined);
        const testFunction = get(eachObject, keyPath);

        testFunction('expected string', noop);
        const globalMock = get(globalTestMocks, keyPath);

        expect(() =>
          globalMock.mock.calls[0][1](),
        ).toThrowErrorMatchingSnapshot();
      });

      test('throws an error when called with an empty array', () => {
        const globalTestMocks = getGlobalTestMocks();
        const eachObject = each.withGlobal(globalTestMocks)([]);
        const testFunction = get(eachObject, keyPath);

        testFunction('expected string', noop);
        const globalMock = get(globalTestMocks, keyPath);

        expect(() =>
          globalMock.mock.calls[0][1](),
        ).toThrowErrorMatchingSnapshot();
      });

      test('calls global with given title', () => {
        const globalTestMocks = getGlobalTestMocks();
        const eachObject = each.withGlobal(globalTestMocks)([[]]);
        const testFunction = get(eachObject, keyPath);
        testFunction('expected string', noop);

        const globalMock = get(globalTestMocks, keyPath);
        expect(globalMock).toHaveBeenCalledTimes(1);
        expect(globalMock).toHaveBeenCalledWith(
          'expected string',
          expectFunction,
          undefined,
        );
      });

      test('calls global with given title when multiple tests cases exist', () => {
        const globalTestMocks = getGlobalTestMocks();
        const eachObject = each.withGlobal(globalTestMocks)([[], []]);
        const testFunction = get(eachObject, keyPath);
        testFunction('expected string', noop);

        const globalMock = get(globalTestMocks, keyPath);
        expect(globalMock).toHaveBeenCalledTimes(2);
        expect(globalMock).toHaveBeenCalledWith(
          'expected string',
          expectFunction,
          undefined,
        );
        expect(globalMock).toHaveBeenCalledWith(
          'expected string',
          expectFunction,
          undefined,
        );
      });

      test('calls global with title containing param values when using printf format', () => {
        const globalTestMocks = getGlobalTestMocks();
        const eachObject = each.withGlobal(globalTestMocks)([
          [
            'hello',
            1,
            null,
            undefined,
            1.2,
            {foo: 'bar'},
            () => {},
            [],
            Infinity,
            NaN,
          ],
          [
            'world',
            1,
            null,
            undefined,
            1.2,
            {baz: 'qux'},
            () => {},
            [],
            Infinity,
            NaN,
          ],
        ]);
        const testFunction = get(eachObject, keyPath);
        testFunction(
          'expected string: %% %%s %s %d %s %s %d %j %s %j %d %d %# %$',
          noop,
        );

        const globalMock = get(globalTestMocks, keyPath);
        expect(globalMock).toHaveBeenCalledTimes(2);
        expect(globalMock).toHaveBeenCalledWith(
          `expected string: % %s hello 1 null undefined 1.2 ${JSON.stringify({
            foo: 'bar',
          })} () => {} [] Infinity NaN 0 1`,
          expectFunction,
          undefined,
        );
        expect(globalMock).toHaveBeenCalledWith(
          `expected string: % %s world 1 null undefined 1.2 ${JSON.stringify({
            baz: 'qux',
          })} () => {} [] Infinity NaN 1 2`,
          expectFunction,
          undefined,
        );
      });

      test('calls global test with title containing bigint param values', () => {
        const globalTestMocks = getGlobalTestMocks();
        const eachObject = each.withGlobal(globalTestMocks)([
          [1n, {nested: 2n}, [3n], -4n],
        ]);
        const testFunction = get(eachObject, keyPath);
        testFunction('expected string: %j %j %j %s', noop);

        const globalMock = get(globalTestMocks, keyPath);
        expect(globalMock).toHaveBeenCalledWith(
          'expected string: "1n" {"nested":"2n"} ["3n"] -4n',
          expectFunction,
          undefined,
        );
      });

      test('calls global test with title containing a cyclic %j param value', () => {
        const cyclic: Record<string, unknown> = {};
        cyclic.self = cyclic;
        const globalTestMocks = getGlobalTestMocks();
        const eachObject = each.withGlobal(globalTestMocks)([[cyclic]]);
        const testFunction = get(eachObject, keyPath);
        testFunction('expected string: %j', noop);

        const globalMock = get(globalTestMocks, keyPath);
        expect(globalMock).toHaveBeenCalledWith(
          'expected string: [Circular]',
          expectFunction,
          undefined,
        );
      });

      test('calls global test with title containing param values holding replacement patterns', () => {
        const globalTestMocks = getGlobalTestMocks();
        const eachObject = each.withGlobal(globalTestMocks)([
          ['$&', '$`', {nested: "$'"}],
        ]);
        const testFunction = get(eachObject, keyPath);
        testFunction('expected string: %p %p %j', noop);

        const globalMock = get(globalTestMocks, keyPath);
        expect(globalMock).toHaveBeenCalledWith(
          `expected string: ${pretty('$&')} ${pretty('$`')} {"nested":"$'"}`,
          expectFunction,
          undefined,
        );
      });

      test('does not call global test with title containing more param values than sprintf placeholders', () => {
        const globalTestMocks = getGlobalTestMocks();
        const eachObject = each.withGlobal(globalTestMocks)([
          ['hello', 1, 2, 3, 4, 5],
          ['world', 1, 2, 3, 4, 5],
        ]);
        const testFunction = get(eachObject, keyPath);
        testFunction('expected string: %s', noop);

        const globalMock = get(globalTestMocks, keyPath);
        expect(globalMock).toHaveBeenCalledTimes(2);
        expect(globalMock).toHaveBeenCalledWith(
          'expected string: hello',
          expectFunction,
          undefined,
        );
        expect(globalMock).toHaveBeenCalledWith(
          'expected string: world',
          expectFunction,
          undefined,
        );
      });

      test('calls global test title with %p placeholder injected at the correct positions', () => {
        const globalTestMocks = getGlobalTestMocks();
        const eachObject = each.withGlobal(globalTestMocks)([
          ['string1', 'pretty1', 'string2', 'pretty2'],
          ['string1', 'pretty1', 'string2', 'pretty2'],
        ]);
        const testFunction = get(eachObject, keyPath);
        testFunction('expected string: %s %p %s %p', noop);

        const globalMock = get(globalTestMocks, keyPath);
        expect(globalMock).toHaveBeenCalledTimes(2);
        expect(globalMock).toHaveBeenCalledWith(
          `expected string: string1 ${pretty('pretty1')} string2 ${pretty(
            'pretty2',
          )}`,
          expectFunction,
          undefined,
        );
        expect(globalMock).toHaveBeenCalledWith(
          `expected string: string1 ${pretty('pretty1')} string2 ${pretty(
            'pretty2',
          )}`,
          expectFunction,
          undefined,
        );
      });

      test('does not calls global test title with %p placeholder when no data is supplied at given position', () => {
        const globalTestMocks = getGlobalTestMocks();
        const eachObject = each.withGlobal(globalTestMocks)([
          ['string1', 'pretty1', 'string2'],
          ['string1', 'pretty1', 'string2'],
        ]);
        const testFunction = get(eachObject, keyPath);
        testFunction('expected string: %s %p %s %p', noop);

        const globalMock = get(globalTestMocks, keyPath);
        expect(globalMock).toHaveBeenCalledTimes(2);
        expect(globalMock).toHaveBeenCalledWith(
          `expected string: string1 ${pretty('pretty1')} string2 %p`,
          expectFunction,
          undefined,
        );
        expect(globalMock).toHaveBeenCalledWith(
          `expected string: string1 ${pretty('pretty1')} string2 %p`,
          expectFunction,
          undefined,
        );
      });

      test('calls global with cb function containing all parameters of each test case when given 1d array', () => {
        const globalTestMocks = getGlobalTestMocks();
        const testCallBack = jest.fn();
        const eachObject = each.withGlobal(globalTestMocks)(['hello', 'world']);
        const testFunction = get(eachObject, keyPath);
        testFunction('expected string', testCallBack);

        const globalMock = get(globalTestMocks, keyPath);

        globalMock.mock.calls[0][1]();
        expect(testCallBack).toHaveBeenCalledTimes(1);
        expect(testCallBack).toHaveBeenCalledWith('hello');

        globalMock.mock.calls[1][1]();
        expect(testCallBack).toHaveBeenCalledTimes(2);
        expect(testCallBack).toHaveBeenCalledWith('world');
      });

      test('calls global with cb function containing all parameters of each test case 2d array', () => {
        const globalTestMocks = getGlobalTestMocks();
        const testCallBack = jest.fn();
        const eachObject = each.withGlobal(globalTestMocks)([
          ['hello', 'world'],
          ['joe', 'bloggs'],
        ]);
        const testFunction = get(eachObject, keyPath);
        testFunction('expected string', testCallBack);

        const globalMock = get(globalTestMocks, keyPath);

        globalMock.mock.calls[0][1]();
        expect(testCallBack).toHaveBeenCalledTimes(1);
        expect(testCallBack).toHaveBeenCalledWith('hello', 'world');

        globalMock.mock.calls[1][1]();
        expect(testCallBack).toHaveBeenCalledTimes(2);
        expect(testCallBack).toHaveBeenCalledWith('joe', 'bloggs');
      });

      test('calls global with given timeout', () => {
        const globalTestMocks = getGlobalTestMocks();
        const eachObject = each.withGlobal(globalTestMocks)([['hello']]);

        const testFunction = get(eachObject, keyPath);
        testFunction('some test', noop, 10_000);
        const globalMock = get(globalTestMocks, keyPath);
        expect(globalMock).toHaveBeenCalledWith(
          'some test',
          expect.any(Function),
          10_000,
        );
      });

      test('calls global with title containing object property when using $variable', () => {
        const globalTestMocks = getGlobalTestMocks();
        const eachObject = each.withGlobal(globalTestMocks)([
          {
            a: 'hello',
            b: 1,
            c: null,
            d: undefined,
            e: 1.2,
            f: {key: 'foo'},
            g: () => {},
            h: [],
            i: Infinity,
            j: NaN,
          },
          {
            a: 'world',
            b: 1,
            c: null,
            d: undefined,
            e: 1.2,
            f: {key: 'bar'},
            g: () => {},
            h: [],
            i: Infinity,
            j: NaN,
          },
        ]);
        const testFunction = get(eachObject, keyPath);
        testFunction(
          'expected string: %% %%s $a $b $c $d $e $f $f.key $g $h $i $j $#',
          noop,
        );

        const globalMock = get(globalTestMocks, keyPath);
        expect(globalMock).toHaveBeenCalledTimes(2);
        expect(globalMock).toHaveBeenCalledWith(
          'expected string: % %s hello 1 null undefined 1.2 {"key": "foo"} foo [Function g] [] Infinity NaN 0',
          expectFunction,
          undefined,
        );
        expect(globalMock).toHaveBeenCalledWith(
          'expected string: % %s world 1 null undefined 1.2 {"key": "bar"} bar [Function g] [] Infinity NaN 1',
          expectFunction,
          undefined,
        );
      });

      test('calls global with title containing param values when using both % placeholder and $variable', () => {
        const globalTestMocks = getGlobalTestMocks();
        const eachObject = each.withGlobal(globalTestMocks)([
          {
            a: 'hello',
            b: 1,
          },
          {
            a: 'world',
            b: 1,
          },
        ]);
        const testFunction = get(eachObject, keyPath);
        testFunction('expected string: %p %# $a $b $#', noop);

        const globalMock = get(globalTestMocks, keyPath);
        expect(globalMock).toHaveBeenCalledTimes(2);
        expect(globalMock).toHaveBeenCalledWith(
          'expected string: {"a": "hello", "b": 1} 0 $a $b $#',
          expectFunction,
          undefined,
        );
        expect(globalMock).toHaveBeenCalledWith(
          'expected string: {"a": "world", "b": 1} 1 $a $b $#',
          expectFunction,
          undefined,
        );
      });

      test('calls global with title containing param values when using %#', () => {
        const globalTestMocks = getGlobalTestMocks();
        const eachObject = each.withGlobal(globalTestMocks)([
          {name: 'foo'},
          {name: 'bar'},
        ]);
        const testFunction = get(eachObject, keyPath);
        testFunction('expected index: %#', () => {});

        const globalMock = get(globalTestMocks, keyPath);
        expect(globalMock).toHaveBeenCalledTimes(2);
        expect(globalMock).toHaveBeenCalledWith(
          'expected index: 0',
          expectFunction,
          undefined,
        );
        expect(globalMock).toHaveBeenCalledWith(
          'expected index: 1',
          expectFunction,
          undefined,
        );
      });

      test('calls global with title containing param values when using $#', () => {
        const globalTestMocks = getGlobalTestMocks();
        const eachObject = each.withGlobal(globalTestMocks)([
          {name: 'foo'},
          {name: 'bar'},
        ]);
        const testFunction = get(eachObject, keyPath);
        testFunction('expected index: $#', () => {});

        const globalMock = get(globalTestMocks, keyPath);
        expect(globalMock).toHaveBeenCalledTimes(2);
        expect(globalMock).toHaveBeenCalledWith(
          'expected index: 0',
          expectFunction,
          undefined,
        );
        expect(globalMock).toHaveBeenCalledWith(
          'expected index: 1',
          expectFunction,
          undefined,
        );
      });

      test('calls global with title containing param values when a key contains regex metacharacters', () => {
        const globalTestMocks = getGlobalTestMocks();
        const eachObject = each.withGlobal(globalTestMocks)([
          {'count(*)': 1, expected: 'one'},
          {'count(*)': 2, expected: 'two'},
        ]);
        const testFunction = get(eachObject, keyPath);
        testFunction('rows: $count(*) is $expected', noop);

        const globalMock = get(globalTestMocks, keyPath);
        expect(globalMock).toHaveBeenCalledTimes(2);
        expect(globalMock).toHaveBeenCalledWith(
          'rows: 1 is one',
          expectFunction,
          undefined,
        );
        expect(globalMock).toHaveBeenCalledWith(
          'rows: 2 is two',
          expectFunction,
          undefined,
        );
      });

      test('calls global for every row when a key contains regex metacharacters and the title has no variables', () => {
        const globalTestMocks = getGlobalTestMocks();
        const eachObject = each.withGlobal(globalTestMocks)([
          {'count(*)': 1},
          {'count(*)': 2},
        ]);
        const testFunction = get(eachObject, keyPath);
        testFunction('aggregate rows', noop);

        const globalMock = get(globalTestMocks, keyPath);
        expect(globalMock).toHaveBeenCalledTimes(2);
        expect(globalMock).toHaveBeenNthCalledWith(
          1,
          'aggregate rows',
          expectFunction,
          undefined,
        );
        expect(globalMock).toHaveBeenNthCalledWith(
          2,
          'aggregate rows',
          expectFunction,
          undefined,
        );
      });

      test('keeps a `.` that is not part of a $variable.path in the title', () => {
        const globalTestMocks = getGlobalTestMocks();
        const eachObject = each.withGlobal(globalTestMocks)([
          {major: 1, minor: 2, next: {major: 3}},
        ]);
        const testFunction = get(eachObject, keyPath);
        testFunction('v$major.$minor is below $next.major.', noop);

        const globalMock = get(globalTestMocks, keyPath);
        expect(globalMock).toHaveBeenCalledTimes(1);
        expect(globalMock).toHaveBeenCalledWith(
          'v1.2 is below 3.',
          expectFunction,
          undefined,
        );
      });

      test('does not treat a `.` in a key as a wildcard matching any variable', () => {
        const globalTestMocks = getGlobalTestMocks();
        const eachObject = each.withGlobal(globalTestMocks)([{'.': 'dot'}]);
        const testFunction = get(eachObject, keyPath);
        testFunction('literal $x stays', noop);

        const globalMock = get(globalTestMocks, keyPath);
        expect(globalMock).toHaveBeenCalledTimes(1);
        expect(globalMock).toHaveBeenCalledWith(
          'literal $x stays',
          expectFunction,
          undefined,
        );
      });

      test('does not treat a `|` in a key as an alternation of two variables', () => {
        const globalTestMocks = getGlobalTestMocks();
        const eachObject = each.withGlobal(globalTestMocks)([{'a|b': 1}]);
        const testFunction = get(eachObject, keyPath);
        testFunction('literal $a stays, $a|b is 1', noop);

        const globalMock = get(globalTestMocks, keyPath);
        expect(globalMock).toHaveBeenCalledTimes(1);
        expect(globalMock).toHaveBeenCalledWith(
          'literal $a stays, 1 is 1',
          expectFunction,
          undefined,
        );
      });

      test('resolves an overlapping key like `a|b` to that entry regardless of insertion order', () => {
        const globalTestMocks = getGlobalTestMocks();
        const eachObject = each.withGlobal(globalTestMocks)([
          {a: 0, 'a|b': 1},
          // key order is reversed on purpose: the result must not depend on it
          // eslint-disable-next-line sort-keys
          {'a|b': 1, a: 0},
        ]);
        const testFunction = get(eachObject, keyPath);
        testFunction('$a|b', noop);

        const globalMock = get(globalTestMocks, keyPath);
        expect(globalMock).toHaveBeenCalledTimes(2);
        expect(globalMock).toHaveBeenNthCalledWith(
          1,
          '1',
          expectFunction,
          undefined,
        );
        expect(globalMock).toHaveBeenNthCalledWith(
          2,
          '1',
          expectFunction,
          undefined,
        );
      });

      test('leaves a `$` in the title alone when the row has no keys', () => {
        const globalTestMocks = getGlobalTestMocks();
        const eachObject = each.withGlobal(globalTestMocks)([{}, {}]);
        const testFunction = get(eachObject, keyPath);
        testFunction('costs $5 total on row $#', noop);

        const globalMock = get(globalTestMocks, keyPath);
        expect(globalMock).toHaveBeenCalledTimes(2);
        expect(globalMock).toHaveBeenCalledWith(
          'costs $5 total on row 0',
          expectFunction,
          undefined,
        );
        expect(globalMock).toHaveBeenCalledWith(
          'costs $5 total on row 1',
          expectFunction,
          undefined,
        );
      });

      test('leaves a `$` in the title alone when a key is an empty string', () => {
        const globalTestMocks = getGlobalTestMocks();
        const eachObject = each.withGlobal(globalTestMocks)([
          {'': 'empty', total: 5},
        ]);
        const testFunction = get(eachObject, keyPath);
        testFunction('costs $5, total is $total', noop);

        const globalMock = get(globalTestMocks, keyPath);
        expect(globalMock).toHaveBeenCalledTimes(1);
        expect(globalMock).toHaveBeenCalledWith(
          'costs $5, total is 5',
          expectFunction,
          undefined,
        );
      });
    });
  }

  test('uses the longest matching row key before following a nested path', () => {
    const globals = getGlobalTestMocks();
    const rows = each.withGlobal(globals)([
      {'user.name': 'Ada'},
      {user: {name: 'Grace'}},
      {user: {name: 'Lin'}, 'user.name': 'Sam'},
    ]);

    rows.test('Hello $user.name!', noop);

    expect(globals.test.mock.calls).toEqual([
      ['Hello Ada!', expectFunction, undefined],
      ['Hello Grace!', expectFunction, undefined],
      ['Hello Sam!', expectFunction, undefined],
    ]);
  });

  test('prefers a nested path when a dotted row key is only a prefix', () => {
    const globals = getGlobalTestMocks();
    const rows = each.withGlobal(globals)([
      {user: {nameId: 'nested'}, 'user.name': 'literal'},
      {
        user: {nameId: 'nested'},
        'user.name': 'literal',
        'user.nameId': 'exact',
      },
    ]);

    rows.test('Hello $user.nameId!', noop);

    expect(globals.test.mock.calls).toEqual([
      ['Hello nested!', expectFunction, undefined],
      ['Hello exact!', expectFunction, undefined],
    ]);
  });

  test('does not match row keys inside longer path segments', () => {
    const globals = getGlobalTestMocks();
    const register = each.withGlobal(globals);

    register([{user: 'Ada'}]).test('$users $user2 $user_id $user!', noop);
    register([{'user.name': 'Ada'}]).test('$user.names $user.name!', noop);

    expect(globals.test.mock.calls).toEqual([
      ['$users $user2 $user_id Ada!', expectFunction, undefined],
      ['$user.names Ada!', expectFunction, undefined],
    ]);
  });

  test('unescapes %% in the title but preserves it in object row values', () => {
    const globals = getGlobalTestMocks();
    const rows = each.withGlobal(globals)([{format: '%s'}, {format: '%%s'}]);

    rows.test('format $format with %%', noop);

    expect(globals.test.mock.calls).toEqual([
      ['format %s with %', expectFunction, undefined],
      ['format %%s with %', expectFunction, undefined],
    ]);
  });

  test('matches a column name containing %% before unescaping the title', () => {
    const globals = getGlobalTestMocks();
    const rows = each.withGlobal(globals)([{'rate%': 1, 'rate%%': 2}]);

    rows.test('$rate%% and %%', noop);

    expect(globals.test).toHaveBeenCalledWith(
      '2 and %',
      expectFunction,
      undefined,
    );
  });

  test('numbers object rows when %$ is the only placeholder', () => {
    const globalTestMocks = getGlobalTestMocks();
    const eachObject = each.withGlobal(globalTestMocks)([
      {name: 'foo'},
      {name: 'bar'},
    ]);

    eachObject.test('case %$', noop);

    expect(globalTestMocks.test.mock.calls).toEqual([
      ['case 1', expectFunction, undefined],
      ['case 2', expectFunction, undefined],
    ]);
  });

  test('replaces every %# and %$ in the title', () => {
    const globalTestMocks = getGlobalTestMocks();
    const eachObject = each.withGlobal(globalTestMocks)([['a'], ['b']]);

    eachObject.test('%# (%$): %s, again %# (%$)', noop);

    expect(globalTestMocks.test.mock.calls).toEqual([
      ['0 (1): a, again 0 (1)', expectFunction, undefined],
      ['1 (2): b, again 1 (2)', expectFunction, undefined],
    ]);
  });

  test('replaces every $# in the title of an array of objects', () => {
    const globalTestMocks = getGlobalTestMocks();
    const eachObject = each.withGlobal(globalTestMocks)([{a: 'x'}, {a: 'y'}]);

    eachObject.test('$# $a, again $#', noop);

    expect(globalTestMocks.test.mock.calls).toEqual([
      ['0 x, again 0', expectFunction, undefined],
      ['1 y, again 1', expectFunction, undefined],
    ]);
  });

  test('leaves a $# inside a value of an array of objects as it is', () => {
    const globalTestMocks = getGlobalTestMocks();
    const eachObject = each.withGlobal(globalTestMocks)([{a: 'issue $#1'}]);

    eachObject.test('$#: $a', noop);
    eachObject.test('$a, row $#', noop);

    expect(globalTestMocks.test.mock.calls).toEqual([
      ['0: issue $#1', expectFunction, undefined],
      ['issue $#1, row 0', expectFunction, undefined],
    ]);
  });

  test('leaves a %# or %$ inside a value as it is', () => {
    const globalTestMocks = getGlobalTestMocks();
    const eachObject = each.withGlobal(globalTestMocks)([['issue %#1 %$']]);

    eachObject.test('%#: %s, %#', noop);

    expect(globalTestMocks.test.mock.calls).toEqual([
      ['0: issue %#1 %$, 0', expectFunction, undefined],
    ]);
  });

  describe('done callback', () => {
    test.each([
      [['test']],
      [['test', 'only']],
      [['test', 'concurrent']],
      [['test', 'concurrent', 'only']],
      [['it']],
      [['fit']],
      [['it', 'only']],
    ])(
      'calls %O with done when cb function has more args than params of given test row',
      keyPath => {
        const globalTestMocks = getGlobalTestMocks();
        const eachObject = each.withGlobal(globalTestMocks)([['hello']]);

        const testFunction = get(eachObject, keyPath);
        testFunction('expected string', (hello, done) => {
          expect(hello).toBe('hello');
          expect(done).toBe('DONE');
        });
        get(globalTestMocks, keyPath).mock.calls[0][1]('DONE');
      },
    );

    test.each([[['describe']], [['fdescribe']], [['describe', 'only']]])(
      'does not call %O with done when test function has more args than params of given test row',
      keyPath => {
        const globalTestMocks = getGlobalTestMocks();
        const eachObject = each.withGlobal(globalTestMocks)([['hello']]);

        const testFunction = get(eachObject, keyPath);
        testFunction('expected string', function (hello, done) {
          expect(hello).toBe('hello');
          // eslint-disable-next-line prefer-rest-params
          expect(arguments).toHaveLength(1);
          expect(done).toBeUndefined();
        });
        get(globalTestMocks, keyPath).mock.calls[0][1]('DONE');
      },
    );
  });

  for (const keyPath of [
    ['xtest'],
    ['test', 'skip'],
    ['test', 'concurrent', 'skip'],
    ['xit'],
    ['it', 'skip'],
    ['xdescribe'],
    ['describe', 'skip'],
  ]) {
    describe(`.${keyPath.join('.')}`, () => {
      test('calls global with given title', () => {
        const globalTestMocks = getGlobalTestMocks();
        const eachObject = each.withGlobal(globalTestMocks)([[]]);
        const testFunction = get(eachObject, keyPath);
        testFunction('expected string', noop);

        const globalMock = get(globalTestMocks, keyPath);
        expect(globalMock).toHaveBeenCalledTimes(1);
        expect(globalMock).toHaveBeenCalledWith(
          'expected string',
          expectFunction,
          undefined,
        );
      });

      test('calls global with given title when multiple tests cases exist', () => {
        const globalTestMocks = getGlobalTestMocks();
        const eachObject = each.withGlobal(globalTestMocks)([[], []]);
        const testFunction = get(eachObject, keyPath);
        testFunction('expected string', noop);

        const globalMock = get(globalTestMocks, keyPath);
        expect(globalMock).toHaveBeenCalledTimes(2);
        expect(globalMock).toHaveBeenCalledWith(
          'expected string',
          expectFunction,
          undefined,
        );
      });

      test('calls global with title containing param values when using sprintf format', () => {
        const globalTestMocks = getGlobalTestMocks();
        const eachObject = each.withGlobal(globalTestMocks)([
          ['hello', 1],
          ['world', 2],
        ]);
        const testFunction = get(eachObject, keyPath);
        testFunction('expected string: %s %s', () => {});

        const globalMock = get(globalTestMocks, keyPath);
        expect(globalMock).toHaveBeenCalledTimes(2);
        expect(globalMock).toHaveBeenCalledWith(
          'expected string: hello 1',
          expectFunction,
          undefined,
        );
        expect(globalMock).toHaveBeenCalledWith(
          'expected string: world 2',
          expectFunction,
          undefined,
        );
      });

      test('calls global with title with placeholder values correctly interpolated', () => {
        const globalTestMocks = getGlobalTestMocks();
        const eachObject = each.withGlobal(globalTestMocks)([
          ['hello', '%d', 10, '%s', {foo: 'bar'}],
          ['world', '%i', 1991, '%p', {foo: 'bar'}],
          ['joe', '%d %d', 10, '%%s', {foo: 'bar'}],
        ]);
        const testFunction = get(eachObject, keyPath);
        testFunction('expected string: %s %s %d %s %p', () => {});

        const globalMock = get(globalTestMocks, keyPath);
        expect(globalMock).toHaveBeenCalledTimes(3);
        expect(globalMock).toHaveBeenCalledWith(
          'expected string: hello %d 10 %s {"foo": "bar"}',
          expectFunction,
          undefined,
        );
        expect(globalMock).toHaveBeenCalledWith(
          'expected string: world %i 1991 %p {"foo": "bar"}',
          expectFunction,
          undefined,
        );
        expect(globalMock).toHaveBeenCalledWith(
          'expected string: joe %d %d 10 %%s {"foo": "bar"}',
          expectFunction,
          undefined,
        );
      });

      test('calls global with title without interpolating placeholders inside a printed value', () => {
        const globalTestMocks = getGlobalTestMocks();
        const eachObject = each.withGlobal(globalTestMocks)([
          [{format: '%d/%m'}, ['%s'], {format: '%j'}, {format: '%p'}, 'done'],
        ]);
        const testFunction = get(eachObject, keyPath);
        testFunction('expected string: %p %j %o %s %s', () => {});

        const globalMock = get(globalTestMocks, keyPath);
        expect(globalMock).toHaveBeenCalledTimes(1);
        expect(globalMock).toHaveBeenCalledWith(
          'expected string: {"format": "%d/%m"} ["%s"] { format: \'%j\' } { format: \'%p\' } done',
          expectFunction,
          undefined,
        );
      });
    });
  }
});
