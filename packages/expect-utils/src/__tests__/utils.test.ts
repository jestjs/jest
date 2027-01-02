/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 */

import {List, OrderedMap, OrderedSet, Record} from 'immutable';
import {stringify} from 'jest-matcher-utils';
import {createContext, runInContext} from 'vm';
import {equals} from '../jasmineUtils';
import {
  arrayBufferEquality,
  emptyObject,
  getObjectSubset,
  getPath,
  isError,
  iterableEquality,
  sparseArrayEquality,
  subsetEquality,
  typeEquality,
} from '../utils';

describe('equals()', () => {
  test('ignores inherited properties', () => {
    const inherits = Object.assign(Object.create({inherited: 1}), {own: 1});

    expect(equals(inherits, {own: 1})).toBe(true);
    expect(equals(inherits, {inherited: 1, own: 1})).toBe(false);
  });

  test('ignores non-enumerable properties', () => {
    const symbol = Symbol('hidden');
    const object = Object.defineProperties(
      {shown: 1},
      {hidden: {value: 1}, [symbol]: {value: 1}},
    );

    expect(equals(object, {shown: 1}, [], true)).toBe(true);
    expect(equals({shown: 1}, object, [], true)).toBe(true);
  });

  test('compares enumerable symbol properties', () => {
    const symbol = Symbol('shown');

    expect(equals({[symbol]: 1}, {[symbol]: 1}, [], true)).toBe(true);
    expect(equals({[symbol]: 1}, {[symbol]: 2}, [], true)).toBe(false);
    expect(equals({[symbol]: 1}, {}, [], true)).toBe(false);
  });

  test('compares objects that have no `hasOwnProperty` method', () => {
    const withoutPrototype = Object.assign(Object.create(null), {a: 1});

    expect(equals(withoutPrototype, {a: 1})).toBe(true);
    expect(equals({hasOwnProperty: 1}, {hasOwnProperty: 1})).toBe(true);
    expect(equals({hasOwnProperty: 1}, {hasOwnProperty: 2})).toBe(false);
  });

  test('compares the keys of proxies', () => {
    const proxy = (target: object) => new Proxy(target, {});

    expect(equals(proxy({a: {b: 1}}), {a: {b: 1}}, [], true)).toBe(true);
    expect(equals(proxy({a: {b: 1}}), {a: {b: 2}}, [], true)).toBe(false);
  });

  test('compares every key while a test mocks `Object.keys`', () => {
    const {keys} = Object;
    const a = {a: 1};
    const b = {a: 2};
    const spy = jest
      .spyOn(Object, 'keys')
      .mockImplementation(value =>
        value === a || value === b ? [] : keys(value),
      );
    let results;
    try {
      results = [equals(a, b), subsetEquality(a, b)];
    } finally {
      spy.mockRestore();
    }

    expect(results).toEqual([false, false]);
  });

  test('compares every key when `Object.keys` was mocked before loading', () => {
    const {keys} = Object;
    const a = {a: 1};
    const b = {a: 2};
    const spy = jest
      .spyOn(Object, 'keys')
      .mockImplementation(value =>
        value === a || value === b ? [] : keys(value),
      );
    let isolatedEquals: typeof equals;
    try {
      jest.isolateModules(() => {
        isolatedEquals = require('../jasmineUtils').equals;
      });
    } finally {
      spy.mockRestore();
    }

    expect(isolatedEquals!(a, b)).toBe(false);
    expect(isolatedEquals!(a, {a: 1})).toBe(true);
  });

  test('ignores a symbol that a proxy lists without a descriptor', () => {
    const proxy = new Proxy(
      {a: 1},
      {ownKeys: () => ['a', Symbol('no descriptor')]},
    );

    expect(equals(proxy, {a: 1})).toBe(true);
    expect(subsetEquality({a: 1}, proxy)).toBe(true);
  });

  test('ignores inherited keys', () => {
    const inherits = Object.assign(Object.create({inherited: 1}), {own: 1});

    expect(equals(inherits, {own: 1})).toBe(true);
    expect(equals(inherits, {inherited: 1, own: 1})).toBe(false);
  });

  test('does not look for `asymmetricMatch` on falsy values', () => {
    const {prototype} = Number;
    const asymmetricMatch = jest.fn(() => true);
    Object.defineProperty(prototype, 'asymmetricMatch', {
      configurable: true,
      value: asymmetricMatch,
    });
    let result;
    try {
      result = equals(0, false);
    } finally {
      Reflect.deleteProperty(prototype, 'asymmetricMatch');
    }

    expect(result).toBe(false);
    expect(asymmetricMatch).not.toHaveBeenCalled();
  });

  test('uses `asymmetricMatch` only when it is a function', () => {
    const matcher = {asymmetricMatch: (other: unknown) => other === 'match'};

    expect(equals('match', matcher)).toBe(true);
    expect(equals(matcher, 'match')).toBe(true);
    expect(equals('other', matcher)).toBe(false);
    for (const asymmetricMatch of [true, null, undefined, {}]) {
      expect(equals('match', {asymmetricMatch})).toBe(false);
      expect(equals({asymmetricMatch}, {asymmetricMatch})).toBe(true);
    }
  });
});

describe('getPath()', () => {
  test('property exists', () => {
    expect(getPath({a: {b: {c: 5}}}, 'a.b.c')).toEqual({
      endPropIsDefined: true,
      hasEndProp: true,
      lastTraversedObject: {c: 5},
      traversedPath: ['a', 'b', 'c'],
      value: 5,
    });

    expect(getPath({a: {b: {c: {d: 1}}}}, 'a.b.c.d')).toEqual({
      endPropIsDefined: true,
      hasEndProp: true,
      lastTraversedObject: {d: 1},
      traversedPath: ['a', 'b', 'c', 'd'],
      value: 1,
    });
  });

  test('property doesnt exist', () => {
    expect(getPath({a: {b: {}}}, 'a.b.c')).toEqual({
      endPropIsDefined: false,
      hasEndProp: false,
      lastTraversedObject: {},
      traversedPath: ['a', 'b'],
      value: undefined,
    });
  });

  test('property exist but undefined', () => {
    expect(getPath({a: {b: {c: undefined}}}, 'a.b.c')).toEqual({
      endPropIsDefined: true,
      hasEndProp: true,
      lastTraversedObject: {c: undefined},
      traversedPath: ['a', 'b', 'c'],
      value: undefined,
    });
  });

  test('property is a getter on class instance', () => {
    class A {
      get a() {
        return 'a';
      }
      get b() {
        return {c: 'c'};
      }
    }

    expect(getPath(new A(), 'a')).toEqual({
      endPropIsDefined: true,
      hasEndProp: true,
      lastTraversedObject: new A(),
      traversedPath: ['a'],
      value: 'a',
    });
    expect(getPath(new A(), 'b.c')).toEqual({
      endPropIsDefined: true,
      hasEndProp: true,
      lastTraversedObject: {c: 'c'},
      traversedPath: ['b', 'c'],
      value: 'c',
    });
  });

  test('property is inherited', () => {
    class A {}
    // @ts-expect-error
    A.prototype.a = 'a';

    expect(getPath(new A(), 'a')).toEqual({
      endPropIsDefined: true,
      hasEndProp: true,
      lastTraversedObject: new A(),
      traversedPath: ['a'],
      value: 'a',
    });
  });

  test('path breaks', () => {
    expect(getPath({a: {}}, 'a.b.c')).toEqual({
      hasEndProp: false,
      lastTraversedObject: {},
      traversedPath: ['a'],
      value: undefined,
    });
  });

  test('empty object at the end', () => {
    expect(getPath({a: {b: {c: {}}}}, 'a.b.c.d')).toEqual({
      endPropIsDefined: false,
      hasEndProp: false,
      lastTraversedObject: {},
      traversedPath: ['a', 'b', 'c'],
      value: undefined,
    });
  });
});

describe('getObjectSubset', () => {
  for (const [object, subset, expected] of [
    [{a: 'b', c: 'd'}, {a: 'd'}, {a: 'b'}],
    [{a: [1, 2], b: 'b'}, {a: [3, 4]}, {a: [1, 2]}],
    [[{a: 'b', c: 'd'}], [{a: 'z'}], [{a: 'b'}]],
    [
      [1, 2],
      [1, 2, 3],
      [1, 2],
    ],
    [{a: [1]}, {a: [1, 2]}, {a: [1]}],
    [new Date('2015-11-30'), new Date('2016-12-30'), new Date('2015-11-30')],
  ]) {
    test(
      `expect(getObjectSubset(${stringify(object)}, ${stringify(subset)}))` +
        `.toEqual(${stringify(expected)})`,
      () => {
        expect(getObjectSubset(object, subset)).toEqual(expected);
      },
    );
  }

  describe('returns the object instance if the subset has no extra properties', () => {
    test('Date', () => {
      const object = new Date('2015-11-30');
      const subset = new Date('2016-12-30');

      expect(getObjectSubset(object, subset)).toBe(object);
    });
  });

  describe('returns the subset instance if its property values are equal', () => {
    test('Object', () => {
      const object = {key0: 'zero', key1: 'one', key2: 'two'};
      const subset = {key0: 'zero', key2: 'two'};

      expect(getObjectSubset(object, subset)).toBe(subset);
    });
  });

  describe('binary data, which is compared by its bytes', () => {
    test('Uint8Array', () => {
      const object = new Uint8Array(3);

      expect(getObjectSubset(object, new Uint8Array(2))).toBe(object);
    });

    test('ArrayBuffer', () => {
      const object = Uint8Array.from([1, 2]).buffer;

      expect(getObjectSubset(object, Uint8Array.from([3, 4]).buffer)).toBe(
        object,
      );
    });

    test('DataView', () => {
      const object = new DataView(Uint8Array.from([1, 2]).buffer);

      expect(
        getObjectSubset(object, new DataView(Uint8Array.from([3, 4]).buffer)),
      ).toBe(object);
    });

    test('data that matches is reported as the expected value', () => {
      // A `Buffer` and a `Uint8Array` of the same bytes match, and printing
      // the received class would report them as a difference.
      const subset = Uint8Array.from([1, 2]);

      expect(getObjectSubset(Buffer.from([1, 2]), subset)).toBe(subset);
    });

    test('a subset that is not binary data picks properties', () => {
      // `toMatchObject` still matches binary data against a description of its
      // properties, which has a subset to print like any other object.
      expect(getObjectSubset(new Uint8Array(3), {'0': 0, '2': 0})).toEqual({
        '0': 0,
        '2': 0,
      });
      expect(getObjectSubset(Uint8Array.from([1, 2]), {length: 2})).toEqual({
        length: 2,
      });
    });
  });

  describe('calculating subsets of objects with circular references', () => {
    test('simple circular references', () => {
      type CircularObj = {a?: string; b?: string; ref?: unknown};

      const nonCircularObj = {a: 'world', b: 'something'};

      const circularObjA: CircularObj = {a: 'hello'};
      circularObjA.ref = circularObjA;

      const circularObjB: CircularObj = {a: 'world'};
      circularObjB.ref = circularObjB;

      const primitiveInsteadOfRef: CircularObj = {b: 'something'};
      primitiveInsteadOfRef.ref = 'not a ref';

      const nonCircularRef: CircularObj = {b: 'something'};
      nonCircularRef.ref = {};

      expect(getObjectSubset(circularObjA, nonCircularObj)).toEqual({
        a: 'hello',
      });
      expect(getObjectSubset(nonCircularObj, circularObjA)).toEqual({
        a: 'world',
      });

      expect(getObjectSubset(circularObjB, circularObjA)).toEqual(circularObjB);

      expect(getObjectSubset(primitiveInsteadOfRef, circularObjA)).toEqual({
        ref: 'not a ref',
      });
      expect(getObjectSubset(nonCircularRef, circularObjA)).toEqual({
        ref: {},
      });
    });

    test('transitive circular references', () => {
      type CircularObj = {a?: string; nestedObj?: unknown};

      const nonCircularObj = {a: 'world', b: 'something'};

      const transitiveCircularObjA: CircularObj = {a: 'hello'};
      transitiveCircularObjA.nestedObj = {parentObj: transitiveCircularObjA};

      const transitiveCircularObjB: CircularObj = {a: 'world'};
      transitiveCircularObjB.nestedObj = {parentObj: transitiveCircularObjB};

      const primitiveInsteadOfRef: CircularObj = {};
      primitiveInsteadOfRef.nestedObj = {otherProp: 'not the parent ref'};

      const nonCircularRef: CircularObj = {};
      nonCircularRef.nestedObj = {otherProp: {}};

      expect(getObjectSubset(transitiveCircularObjA, nonCircularObj)).toEqual({
        a: 'hello',
      });
      expect(getObjectSubset(nonCircularObj, transitiveCircularObjA)).toEqual({
        a: 'world',
      });

      expect(
        getObjectSubset(transitiveCircularObjB, transitiveCircularObjA),
      ).toEqual(transitiveCircularObjB);

      expect(
        getObjectSubset(primitiveInsteadOfRef, transitiveCircularObjA),
      ).toEqual({nestedObj: {otherProp: 'not the parent ref'}});
      expect(getObjectSubset(nonCircularRef, transitiveCircularObjA)).toEqual({
        nestedObj: {otherProp: {}},
      });
    });

    test('circular references inside arrays', () => {
      type TreeNode = {
        children: Array<TreeNode>;
        name: string;
        parent?: TreeNode;
      };
      const createTree = (childName: string) => {
        const root: TreeNode = {children: [], name: 'root'};
        root.children.push({children: [], name: childName, parent: root});
        return root;
      };
      const tree = createTree('received');

      expect(getObjectSubset(tree, createTree('expected'))).toEqual(tree);
    });

    test('an object that is an item of its own array', () => {
      type CircularObj = {a: string; refs: Array<unknown>};
      const createCircularObj = (a: string) => {
        const object: CircularObj = {a, refs: []};
        object.refs.push(object);
        return object;
      };
      const object = createCircularObj('hello');

      expect(getObjectSubset(object, createCircularObj('world'))).toEqual(
        object,
      );
    });

    test('an array that contains itself', () => {
      const createCircularArray = (name: string) => {
        const array: Array<unknown> = [{name}];
        array.push(array);
        return array;
      };
      const array = createCircularArray('received');

      expect(getObjectSubset(array, createCircularArray('expected'))).toEqual(
        array,
      );
    });

    test('a circular reference compared with another subset', () => {
      type Node = {children?: Array<Node>; name: string; parent?: Node};
      const root: Node = {name: 'root'};
      root.children = [{name: 'received', parent: root}];

      expect(
        getObjectSubset(root, {
          children: [{name: 'expected', parent: {name: 'root'}}],
        }),
      ).toEqual({children: [{name: 'received', parent: {name: 'root'}}]});
    });

    test('an object repeated on the same level is not a circular reference', () => {
      const object = {a: 1, b: 2};

      expect(getObjectSubset([object, object], [{a: 0}, {b: 0}])).toEqual([
        {a: 1},
        {b: 2},
      ]);
      expect(
        getObjectSubset(
          {first: object, second: object},
          {first: {a: 0}, second: {b: 0}},
        ),
      ).toEqual({first: {a: 1}, second: {b: 2}});
    });
  });
});

describe('emptyObject()', () => {
  test('matches an empty object', () => {
    expect(emptyObject({})).toBe(true);
  });

  test('does not match an object with keys', () => {
    expect(emptyObject({foo: undefined})).toBe(false);
  });

  test('does not match a non-object', () => {
    expect(emptyObject(null)).toBe(false);
    expect(emptyObject(34)).toBe(false);
  });
});

describe('getObjectSubset() with array properties', () => {
  test('keeps only the non-index properties that the subset has', () => {
    const received = Object.assign([1], {extra: 1, foo: 2});
    const subset = Object.assign([1], {foo: 1});

    expect(
      equals(
        getObjectSubset(received, subset),
        Object.assign([1], {foo: 2}),
        [],
        true,
      ),
    ).toBe(true);
  });
});

describe('subsetEquality()', () => {
  test('matching object returns true', () => {
    expect(subsetEquality({foo: 'bar'}, {foo: 'bar'})).toBe(true);
  });

  test('object without keys is undefined', () => {
    expect(subsetEquality('foo', 'bar')).toBeUndefined();
  });

  test('objects to not match', () => {
    expect(subsetEquality({foo: 'bar'}, {foo: 'baz'})).toBe(false);
    expect(subsetEquality('foo', {foo: 'baz'})).toBe(false);
  });

  test('a regular expression is not an object with keys', () => {
    expect(subsetEquality(/a/, /b/)).toBeUndefined();
    expect(subsetEquality({foo: /a/}, {foo: /b/})).toBe(false);
    expect(subsetEquality({foo: /a/}, {foo: /a/i})).toBe(false);
    expect(subsetEquality({foo: 'a'}, {foo: /a/})).toBe(false);
    expect(subsetEquality({foo: 5}, {foo: /5/})).toBe(false);
    expect(subsetEquality({bar: 1, foo: /a/i}, {foo: /a/i})).toBe(true);
  });

  test('a regular expression from another realm is not an object with keys', () => {
    const context = createContext({});
    expect(
      subsetEquality({foo: /a/}, {foo: runInContext('/b/', context)}),
    ).toBe(false);
    expect(
      subsetEquality({foo: /b/}, {foo: runInContext('/b/', context)}),
    ).toBe(true);
  });

  test('binary data is not an object with keys', () => {
    expect(
      subsetEquality(Uint8Array.from([1]), Uint8Array.from([2])),
    ).toBeUndefined();
    expect(
      subsetEquality(
        {foo: Uint8Array.from([1, 2, 3])},
        {foo: Uint8Array.from([1, 2])},
      ),
    ).toBe(false);
    expect(
      subsetEquality(
        {foo: Uint8Array.from([1, 2])},
        {foo: Uint8Array.from([1, 2])},
      ),
    ).toBe(true);
    expect(
      subsetEquality(
        {foo: Uint8Array.from([1]).buffer},
        {foo: Uint8Array.from([2]).buffer},
      ),
    ).toBe(false);
    expect(
      subsetEquality(
        {foo: new DataView(Uint8Array.from([1]).buffer)},
        {foo: new DataView(Uint8Array.from([2]).buffer)},
      ),
    ).toBe(false);
  });

  test('null does not return errors', () => {
    expect(subsetEquality(null, {foo: 'bar'})).not.toBeTruthy();
  });

  test('undefined does not return errors', () => {
    expect(subsetEquality(undefined, {foo: 'bar'})).not.toBeTruthy();
  });

  describe('arrays', () => {
    const symbol = Symbol('extra');
    const withProperties = (array: Array<unknown>, properties: object) =>
      Object.assign(array, properties);

    test('ignores non-index properties that the subset does not have', () => {
      const received = withProperties([1], {extra: 1, [symbol]: 1});

      expect(subsetEquality(received, [1])).toBe(true);
      expect(subsetEquality([received], [[1]])).toBe(true);
      expect(subsetEquality({a: received}, {a: [1]})).toBe(true);
      expect(subsetEquality(withProperties([1], {'01': 1}), [1])).toBe(true);
      expect(subsetEquality(withProperties([1], {4_294_967_295: 1}), [1])).toBe(
        true,
      );
      expect(subsetEquality({a: /a/.exec('ab')}, {a: ['a']})).toBe(true);
    });

    test('compares non-index properties that the subset has', () => {
      const subset = withProperties([1], {foo: 1});

      expect(
        subsetEquality(withProperties([1], {bar: 2, foo: 1}), subset),
      ).toBe(true);
      expect(subsetEquality(withProperties([1], {foo: 2}), subset)).toBe(false);
      expect(subsetEquality([1], subset)).toBe(false);
    });

    test('compares every item', () => {
      expect(subsetEquality([1, 2], [1])).toBe(false);
      expect(subsetEquality([1], [1, 2])).toBe(false);
      expect(subsetEquality([1, 2], [2, 1])).toBe(false);
      expect(subsetEquality([{a: 1, b: 2}], [{a: 1}])).toBe(true);
    });

    test('treats a missing item as undefined', () => {
      const sparse: Array<unknown> = [];
      sparse[2 ** 32 - 2] = 1;

      expect(subsetEquality([1, undefined], [1])).toBe(true);
      expect(subsetEquality([1], [1, undefined])).toBe(true);
      expect(subsetEquality(sparse, [])).toBe(false);
      expect(subsetEquality([], [{}])).toBe(false);
    });

    test('supports circular references', () => {
      const circular = (item: unknown) => {
        const array = [item];
        array.push(array);
        return array;
      };

      expect(subsetEquality(circular(1), circular(1))).toBe(true);
      expect(subsetEquality(circular(1), circular(2))).toBe(false);
      expect(
        subsetEquality(withProperties(circular(1), {extra: 1}), circular(1)),
      ).toBe(true);
      expect(
        subsetEquality(withProperties(circular(1), {extra: 1}), circular(2)),
      ).toBe(false);
    });
  });

  describe('matching subsets with circular references', () => {
    test('simple circular references', () => {
      type CircularObj = {a?: string; ref?: unknown};

      const circularObjA1: CircularObj = {a: 'hello'};
      circularObjA1.ref = circularObjA1;

      const circularObjA2: CircularObj = {a: 'hello'};
      circularObjA2.ref = circularObjA2;

      const circularObjB: CircularObj = {a: 'world'};
      circularObjB.ref = circularObjB;

      const primitiveInsteadOfRef: CircularObj = {};
      primitiveInsteadOfRef.ref = 'not a ref';

      expect(subsetEquality(circularObjA1, {})).toBe(true);
      expect(subsetEquality({}, circularObjA1)).toBe(false);
      expect(subsetEquality(circularObjA2, circularObjA1)).toBe(true);
      expect(subsetEquality(circularObjB, circularObjA1)).toBe(false);
      expect(subsetEquality(primitiveInsteadOfRef, circularObjA1)).toBe(false);
    });

    test('referenced object on same level should not regarded as circular reference', () => {
      const referencedObj = {abc: 'def'};
      const object = {
        a: {abc: 'def'},
        b: {abc: 'def', zzz: 'zzz'},
      };
      const thisIsNotCircular = {
        a: referencedObj,
        b: referencedObj,
      };
      expect(subsetEquality(object, thisIsNotCircular)).toBeTruthy();
    });

    test('transitive circular references', () => {
      type CircularObj = {a: string; nestedObj?: unknown};

      const transitiveCircularObjA1: CircularObj = {a: 'hello'};
      transitiveCircularObjA1.nestedObj = {parentObj: transitiveCircularObjA1};

      const transitiveCircularObjA2: CircularObj = {a: 'hello'};
      transitiveCircularObjA2.nestedObj = {
        parentObj: transitiveCircularObjA2,
      };

      const transitiveCircularObjB: CircularObj = {a: 'world'};
      transitiveCircularObjB.nestedObj = {
        parentObj: transitiveCircularObjB,
      };

      const primitiveInsteadOfRef = {
        parentObj: 'not the parent ref',
      };

      expect(subsetEquality(transitiveCircularObjA1, {})).toBe(true);
      expect(subsetEquality({}, transitiveCircularObjA1)).toBe(false);
      expect(
        subsetEquality(transitiveCircularObjA2, transitiveCircularObjA1),
      ).toBe(true);
      expect(
        subsetEquality(transitiveCircularObjB, transitiveCircularObjA1),
      ).toBe(false);
      expect(
        subsetEquality(primitiveInsteadOfRef, transitiveCircularObjA1),
      ).toBe(false);
    });

    test('ignores extra properties of an object that links back to itself', () => {
      type Node = {child?: Node; extra?: string; name?: string; parent?: Node};
      const createTree = (childName: string, properties: Node = {}) => {
        const root: Node = {...properties};
        root.child = {name: childName, parent: root};
        return root;
      };
      const received = createTree('a', {extra: 'not in the subset'});

      expect(subsetEquality(received, createTree('a'))).toBe(true);
      expect(subsetEquality(received, createTree('b'))).toBe(false);
    });

    test('compares a circular reference that leads to a different received object', () => {
      type Node = {name: string; next?: Node};
      const createLoop = (name: string) => {
        const node: Node = {name};
        node.next = node;
        return node;
      };
      const subset = createLoop('a');

      expect(subsetEquality({name: 'a', next: createLoop('a')}, subset)).toBe(
        true,
      );
      expect(subsetEquality({name: 'a', next: createLoop('b')}, subset)).toBe(
        false,
      );
    });
  });

  describe('matching subsets with symbols', () => {
    describe('same symbol', () => {
      test('objects to not match with value diff', () => {
        const symbol = Symbol('foo');
        expect(subsetEquality({[symbol]: 1}, {[symbol]: 2})).toBe(false);
      });

      test('objects to match with non-enumerable symbols', () => {
        const symbol = Symbol('foo');
        const foo = {};
        Object.defineProperty(foo, symbol, {
          enumerable: false,
          value: 1,
        });
        const bar = {};
        Object.defineProperty(bar, symbol, {
          enumerable: false,
          value: 2,
        });
        expect(subsetEquality(foo, bar)).toBe(true);
      });
    });

    describe('different symbol', () => {
      test('objects to not match with same value', () => {
        expect(subsetEquality({[Symbol('foo')]: 1}, {[Symbol('foo')]: 2})).toBe(
          false,
        );
      });
      test('objects to match with non-enumerable symbols', () => {
        const foo = {};
        Object.defineProperty(foo, Symbol('foo'), {
          enumerable: false,
          value: 1,
        });
        const bar = {};
        Object.defineProperty(bar, Symbol('foo'), {
          enumerable: false,
          value: 2,
        });
        expect(subsetEquality(foo, bar)).toBe(true);
      });
    });
  });

  describe('subset is not object with keys', () => {
    test('returns true if subset has keys', () => {
      expect(subsetEquality({foo: 'bar'}, {foo: 'bar'})).toBe(true);
    });
    test('returns true if subset has Symbols', () => {
      const symbol = Symbol('foo');
      expect(subsetEquality({[symbol]: 'bar'}, {[symbol]: 'bar'})).toBe(true);
    });
    test('returns undefined if subset has no keys', () => {
      expect(subsetEquality('foo', 'bar')).toBeUndefined();
    });
    test('returns undefined if subset is null', () => {
      expect(subsetEquality({foo: 'bar'}, null)).toBeUndefined();
    });
    test('returns undefined if subset is Error', () => {
      expect(subsetEquality({foo: 'bar'}, new Error())).toBeUndefined();
    });
    test('returns undefined if subset is Array', () => {
      expect(subsetEquality({foo: 'bar'}, [])).toBeUndefined();
    });
    test('returns undefined if subset is Date', () => {
      expect(subsetEquality({foo: 'bar'}, new Date())).toBeUndefined();
    });
    test('returns undefined if subset is Set', () => {
      expect(subsetEquality({foo: 'bar'}, new Set())).toBeUndefined();
    });
    test('returns undefined if subset is Map', () => {
      expect(subsetEquality({foo: 'bar'}, new Map())).toBeUndefined();
    });
  });
});

describe('iterableEquality', () => {
  test('does not consume an iterator when comparing it with itself', () => {
    const iterator = [1, 2].values();

    expect(iterableEquality(iterator, iterator)).toBe(true);
    expect(iterator.next().value).toBe(1);
  });

  test('does not consume a stored iterator when comparing its iterable with itself', () => {
    const iterator = [1, 2].values();
    const iterable = {[Symbol.iterator]: () => iterator};

    expect(iterableEquality(iterable, iterable)).toBe(true);
    expect(iterator.next().value).toBe(1);
  });

  test('compares both traversals when the same iterable creates fresh iterators', () => {
    let value = 0;
    const iterable = {
      *[Symbol.iterator]() {
        yield ++value;
      },
    };

    expect(iterableEquality(iterable, iterable)).toBe(false);
  });

  test('compares distinct iterators by their values', () => {
    expect(iterableEquality([1, 2].values(), [1, 2].values())).toBe(true);
    expect(iterableEquality([1, 2].values(), [1, 3].values())).toBe(false);
  });

  test('returns true when given circular iterators', () => {
    class Iter {
      *[Symbol.iterator]() {
        yield this;
      }
    }

    const a = new Iter();
    const b = new Iter();

    expect(iterableEquality(a, b)).toBe(true);
  });

  test('returns true when given circular Set', () => {
    const a = new Set();
    a.add(a);
    const b = new Set();
    b.add(b);
    expect(iterableEquality(a, b)).toBe(true);
  });

  test('compares a self-referencing Map nested inside a Set', () => {
    const createSet = (value: number) => {
      const map = new Map<string, unknown>();
      map.set('self', map);
      map.set('value', value);
      return new Set([map]);
    };

    const equalByMagnitude = (a: unknown, b: unknown) =>
      typeof a === 'number' && typeof b === 'number'
        ? Math.abs(a) === Math.abs(b)
        : undefined;

    expect(iterableEquality(createSet(1), createSet(1))).toBe(true);
    expect(iterableEquality(createSet(1), createSet(-1))).toBe(false);
    expect(
      iterableEquality(createSet(1), createSet(-1), [equalByMagnitude]),
    ).toBe(true);
  });

  test('returns true when given nested Sets', () => {
    expect(
      iterableEquality(
        new Set([new Set([[1]]), new Set([[2]])]),
        new Set([new Set([[2]]), new Set([[1]])]),
      ),
    ).toBe(true);
    expect(
      iterableEquality(
        new Set([new Set([[1]]), new Set([[2]])]),
        new Set([new Set([[3]]), new Set([[1]])]),
      ),
    ).toBe(false);
  });

  test('returns false when given inequal set within a set', () => {
    expect(
      iterableEquality(new Set([new Set([2])]), new Set([new Set([1, 2])])),
    ).toBe(false);
    expect(
      iterableEquality(new Set([new Set([2])]), new Set([new Set([1, 2])])),
    ).toBe(false);
  });

  test('returns false when given inequal map within a set', () => {
    expect(
      iterableEquality(
        new Set([new Map([['a', 2]])]),
        new Set([new Map([['a', 3]])]),
      ),
    ).toBe(false);
    expect(
      iterableEquality(new Set([new Set([2])]), new Set([new Set([1, 2])])),
    ).toBe(false);
  });

  test('returns false when given inequal set within a map', () => {
    expect(
      iterableEquality(
        new Map([['one', new Set([2])]]),
        new Map([['one', new Set([1, 2])]]),
      ),
    ).toBe(false);
  });

  test('returns true when given iterator within equal objects', () => {
    const a = {
      [Symbol.iterator]: () => ({next: () => ({done: true})}),
      a: [],
    };
    const b = {
      [Symbol.iterator]: () => ({next: () => ({done: true})}),
      a: [],
    };

    expect(iterableEquality(a, b)).toBe(true);
  });

  test('returns false when given iterator within inequal objects', () => {
    const a = {
      [Symbol.iterator]: () => ({next: () => ({done: true})}),
      a: [1],
    };
    const b = {
      [Symbol.iterator]: () => ({next: () => ({done: true})}),
      a: [],
    };

    expect(iterableEquality(a, b)).toBe(false);
  });

  test('returns false when given iterator within inequal nested objects', () => {
    const a = {
      [Symbol.iterator]: () => ({next: () => ({done: true})}),
      a: {
        b: [1],
      },
    };
    const b = {
      [Symbol.iterator]: () => ({next: () => ({done: true})}),
      a: {
        b: [],
      },
    };

    expect(iterableEquality(a, b)).toBe(false);
  });

  test('returns true when given circular Set shape', () => {
    const a1 = new Set();
    const a2 = new Set();
    a1.add(a2);
    a2.add(a1);
    const b = new Set();
    b.add(b);

    expect(iterableEquality(a1, b)).toBe(true);
  });

  test('returns true when given circular key in Map', () => {
    const a = new Map();
    a.set(a, 'a');
    const b = new Map();
    b.set(b, 'a');

    expect(iterableEquality(a, b)).toBe(true);
  });

  test('returns true when given nested Maps', () => {
    expect(
      iterableEquality(
        new Map([['hello', new Map([['world', 'foobar']])]]),
        new Map([['hello', new Map([['world', 'qux']])]]),
      ),
    ).toBe(false);
    expect(
      iterableEquality(
        new Map([['hello', new Map([['world', 'foobar']])]]),
        new Map([['hello', new Map([['world', 'foobar']])]]),
      ),
    ).toBe(true);
  });

  test('returns true when given circular key and value in Map', () => {
    const a = new Map();
    a.set(a, a);
    const b = new Map();
    b.set(b, b);

    expect(iterableEquality(a, b)).toBe(true);
  });

  test('returns true when given circular value in Map', () => {
    const a = new Map();
    a.set('a', a);
    const b = new Map();
    b.set('a', b);

    expect(iterableEquality(a, b)).toBe(true);
  });

  test('returns true when given Immutable Lists without an OwnerID', () => {
    const a = List([1, 2, 3]);
    const b = a.filter(v => v > 0);

    expect(iterableEquality(a, b)).toBe(true);
  });

  test('returns true when given Immutable OrderedMaps without an OwnerID', () => {
    const a = OrderedMap().set('saving', true);
    const b = OrderedMap().merge({saving: true});
    expect(iterableEquality(a, b)).toBe(true);
  });

  test('returns true when given Immutable OrderedSets without an OwnerID', () => {
    const a = OrderedSet().add('newValue');
    const b = List(['newValue']).toOrderedSet();
    expect(iterableEquality(a, b)).toBe(true);
  });

  test('returns true when given Immutable Record without an OwnerID', () => {
    class TestRecord extends Record({dummy: ''}) {}
    const a = new TestRecord().merge({dummy: 'data'});
    const b = new TestRecord().set('dummy', 'data');
    expect(iterableEquality(a, b)).toBe(true);
  });

  test('returns true when given a symbols keys within equal objects', () => {
    const KEY = Symbol();

    const a = {
      [Symbol.iterator]: () => ({next: () => ({done: true})}),
      [KEY]: [],
    };
    const b = {
      [Symbol.iterator]: () => ({next: () => ({done: true})}),
      [KEY]: [],
    };

    expect(iterableEquality(a, b)).toBe(true);
  });

  test('returns false when given a symbols keys within inequal objects', () => {
    const KEY = Symbol();

    const a = {
      [Symbol.iterator]: () => ({next: () => ({done: true})}),
      [KEY]: [1],
    };
    const b = {
      [Symbol.iterator]: () => ({next: () => ({done: true})}),
      [KEY]: [],
    };

    expect(iterableEquality(a, b)).toBe(false);
  });

  test('does not throw when iterating an object with a TypedArray iterator', () => {
    const badIterable = {
      [Symbol.iterator]: Uint8Array.prototype[Symbol.iterator],
    };

    expect(() => iterableEquality(badIterable, badIterable)).not.toThrow();
    // Returns undefined so equals() can fall through to Object.is / property checks.
    expect(iterableEquality(badIterable, badIterable)).toBeUndefined();
    // Same reference must still be considered equal via equals().
    expect(equals(badIterable, badIterable, [iterableEquality])).toBe(true);
  });
});

describe('typeEquality', () => {
  test('returns undefined if given mock.calls and []', () => {
    expect(typeEquality(jest.fn().mock.calls, [])).toBeUndefined();
  });

  test('returns undefined for cross-realm plain objects', () => {
    const context = createContext({});
    const otherRealmObject = runInContext('({key: "test"})', context);
    expect(typeEquality(otherRealmObject, {key: 'test'})).toBeUndefined();
  });

  test('returns undefined for cross-realm Maps', () => {
    const context = createContext({});
    const otherRealmMap = runInContext('new Map([["key", "value"]])', context);
    expect(
      typeEquality(otherRealmMap, new Map([['key', 'value']])),
    ).toBeUndefined();
  });

  test('returns undefined for cross-realm Sets', () => {
    const context = createContext({});
    const otherRealmSet = runInContext('new Set(["test"])', context);
    expect(typeEquality(otherRealmSet, new Set(['test']))).toBeUndefined();
  });

  test('returns undefined for cross-realm Dates', () => {
    const context = createContext({});
    const otherRealmDate = runInContext('new Date("2023-01-01")', context);
    expect(
      typeEquality(otherRealmDate, new Date('2023-01-01')),
    ).toBeUndefined();
  });

  test('returns undefined for cross-realm RegExps', () => {
    const context = createContext({});
    const otherRealmRegExp = runInContext('/test/gi', context);
    expect(typeEquality(otherRealmRegExp, /test/gi)).toBeUndefined();
  });

  test('returns false for different user-defined classes with same name', () => {
    class Child {
      a: number;
      constructor(a: number) {
        this.a = a;
      }
    }
    const OtherChild = class Child {
      a: number;
      constructor(a: number) {
        this.a = a;
      }
    };
    expect(typeEquality(new Child(1), new OtherChild(1))).toBe(false);
  });
});

describe('iterableEquality of own properties', () => {
  class Iterable {
    constructor(properties: object) {
      Object.assign(this, properties);
    }

    *[Symbol.iterator]() {
      yield 1;
    }
  }
  const symbol = Symbol('symbol');
  const isEqual = (a: object, b: object) => [
    iterableEquality(new Iterable(a), new Iterable(b)),
    iterableEquality(new Iterable(b), new Iterable(a)),
  ];

  test('ignores their order', () => {
    /* eslint-disable sort-keys */
    expect(isEqual({a: 1, b: 2}, {b: 2, a: 1})).toEqual([true, true]);
    expect(isEqual({a: 1, b: 2}, {b: 1, a: 2})).toEqual([false, false]);
    /* eslint-enable */
  });

  test('compares which ones exist', () => {
    expect(isEqual({a: 1}, {})).toEqual([false, false]);
    expect(isEqual({a: undefined}, {b: undefined})).toEqual([false, false]);
    expect(isEqual({a: 1}, {[symbol]: 1})).toEqual([false, false]);
  });

  test('ignores hidden ones', () => {
    for (const key of ['hidden', symbol]) {
      const a = new Iterable({a: 1});
      const b = Object.defineProperty(new Iterable({a: 1}), key, {value: 1});

      expect(iterableEquality(a, b)).toBe(true);
      expect(iterableEquality(b, a)).toBe(true);

      const c = new Iterable({[key]: 1});
      const d = Object.defineProperty(new Iterable({a: 1}), key, {value: 1});
      expect(iterableEquality(c, d)).toBe(false);
      expect(iterableEquality(d, c)).toBe(false);
    }
  });

  test('ignores an own iterator', () => {
    const create = () => ({
      a: 1,
      *[Symbol.iterator]() {
        yield 1;
      },
    });

    expect(iterableEquality(create(), create())).toBe(true);
  });

  test('compares iterables in them', () => {
    expect(isEqual({a: new Set([1])}, {a: new Set([1])})).toEqual([true, true]);
    expect(isEqual({a: new Set([1])}, {a: new Set([2])})).toEqual([
      false,
      false,
    ]);
  });

  test('uses custom testers', () => {
    const equalByMagnitude = (a: unknown, b: unknown) =>
      typeof a === 'number' && typeof b === 'number'
        ? Math.abs(a) === Math.abs(b)
        : undefined;
    const a = new Iterable({a: 1});
    const b = new Iterable({a: -1});

    expect(iterableEquality(a, b)).toBe(false);
    expect(iterableEquality(a, b, [equalByMagnitude])).toBe(true);
  });

  test('supports circular references', () => {
    const create = (value: number) => {
      const iterable = new Iterable({}) as any;
      iterable.child = {parent: iterable, value};
      return iterable;
    };

    expect(iterableEquality(create(1), create(1))).toBe(true);
    expect(iterableEquality(create(1), create(2))).toBe(false);
  });

  test('tells circular references to different objects apart', () => {
    const a = new Iterable({}) as any;
    a.child = new Iterable({child: a});
    const b = new Iterable({}) as any;
    b.child = b;

    for (const testers of [[], [iterableEquality, subsetEquality]]) {
      expect(iterableEquality(a, b, testers)).toBe(false);
      expect(iterableEquality(b, a, testers)).toBe(false);
    }
  });

  test('tells circular references through other objects apart', () => {
    const create = () => new Iterable({}) as any;

    const a = create();
    a.child = a;
    const throughObject = create();
    throughObject.child = {child: throughObject};
    const throughArray = create();
    throughArray.child = [throughArray];

    // The same objects, but one repeats after two steps and one after one.
    const c = create();
    c.child = {child: create()};
    c.child.child.child = c.child;
    const d = create();
    d.child = {child: create()};
    d.child.child.child = {child: d.child.child};

    for (const testers of [[], [iterableEquality, subsetEquality]]) {
      for (const [x, y] of [
        [a, throughObject],
        [throughObject, throughArray],
      ]) {
        expect(iterableEquality(x, x, testers)).toBe(true);
        expect(iterableEquality(x, y, testers)).toBe(false);
        expect(iterableEquality(y, x, testers)).toBe(false);
      }
    }

    expect(iterableEquality(c, d)).toBe(false);
    expect(iterableEquality(d, c)).toBe(false);
    // `toMatchObject` also accepts these when they aren't iterable.
    const testers = [iterableEquality, subsetEquality];
    expect(iterableEquality(c, d, testers)).toBe(true);
    expect(iterableEquality(d, c, testers)).toBe(true);
  });

  describe('in `toStrictEqual`', () => {
    const testers = [
      iterableEquality,
      typeEquality,
      sparseArrayEquality,
      arrayBufferEquality,
    ];

    test('tells circular references through arrays apart', () => {
      const create = () => new Iterable({}) as any;
      const a = create();
      a.child = [create()];
      a.child[0].child = a.child;
      const b = create();
      b.child = [create()];
      b.child[0].child = [b.child[0]];

      for (const x of [a, b]) {
        expect(iterableEquality(x, x, testers)).toBe(true);
        const y = x === a ? b : a;
        expect(iterableEquality(x, y, testers)).toBe(false);
        expect(iterableEquality(x, y)).toBe(false);
      }

      const same = create();
      same.child = [create()];
      same.child[0].child = same.child;
      expect(iterableEquality(a, same, testers)).toBe(true);
    });

    test('compares iterables in arrays without `iterableEquality` in the testers', () => {
      const create = (value: number) =>
        new Iterable({child: [new Set([value])]});

      const sparseOnly = [sparseArrayEquality];
      expect(iterableEquality(create(1), create(1), sparseOnly)).toBe(true);
      expect(iterableEquality(create(1), create(2), sparseOnly)).toBe(false);
    });

    test('compares arrays strictly', () => {
      const compare = (x: unknown, y: unknown) =>
        iterableEquality(
          new Iterable({child: x}),
          new Iterable({child: y}),
          testers,
        );

      expect(compare([1, [2, {a: 1}]], [1, [2, {a: 1}]])).toBe(true);
      expect(compare([new Set([1])], [new Set([1])])).toBe(true);
      expect(compare([new Set([1])], [new Set([2])])).toBe(false);
      // eslint-disable-next-line no-sparse-arrays
      expect(compare([1, ,], [1, undefined])).toBe(false);
      expect(compare([{a: undefined}], [{}])).toBe(false);
      expect(compare([1], [1, 2])).toBe(false);
      expect(compare([1], {0: 1})).toBe(false);
      // Different classes, which `typeEquality` tells apart.
      expect(compare([new (class {})()], [{}])).toBe(false);
    });
  });

  test.each(['some', 'filter', 'every'] as const)(
    'works while a test mocks `Array.prototype.%s`',
    method => {
      const spy = jest
        .spyOn(Array.prototype, method as 'some')
        .mockReturnValue((method === 'filter' ? [] : false) as never);
      const results = [
        iterableEquality(new Iterable({a: 1}), new Iterable({a: 1})),
        iterableEquality(new Iterable({a: 1}), new Iterable({a: 2})),
      ];
      spy.mockRestore();

      expect(results).toEqual([true, false]);
    },
  );
});

describe('iterableEquality (cross-realm)', () => {
  test('returns true for cross-realm Sets with same values', () => {
    const context = createContext({});
    const otherRealmSet = runInContext('new Set([1, 2, 3])', context);
    expect(iterableEquality(otherRealmSet, new Set([1, 2, 3]))).toBe(true);
  });

  test('returns true for cross-realm Maps with same entries', () => {
    const context = createContext({});
    const otherRealmMap = runInContext(
      'new Map([["a", 1], ["b", 2]])',
      context,
    );
    expect(
      iterableEquality(
        otherRealmMap,
        new Map([
          ['a', 1],
          ['b', 2],
        ]),
      ),
    ).toBe(true);
  });

  test('returns false for cross-realm Sets with different values', () => {
    const context = createContext({});
    const otherRealmSet = runInContext('new Set([1, 2])', context);
    expect(iterableEquality(otherRealmSet, new Set([1, 2, 3]))).toBe(false);
  });
});

describe('sparseArrayEquality', () => {
  test('compares only enumerable symbol keys in both directions', () => {
    const visible = Symbol('visible');
    const hidden = Symbol('hidden');
    const array = Object.assign([1], {[visible]: 2});
    Object.defineProperty(array, hidden, {value: 2});

    const same = Object.assign([1], {[visible]: 2});
    const different = Object.assign([1], {[hidden]: 2});

    expect(sparseArrayEquality(array, same)).toBe(true);
    expect(sparseArrayEquality(same, array)).toBe(true);
    expect(sparseArrayEquality(array, different)).toBe(false);
    expect(sparseArrayEquality(different, array)).toBe(false);
  });
});

describe('arrayBufferEquality', () => {
  test('returns undefined if given a non instance of ArrayBuffer', () => {
    expect(arrayBufferEquality(2, 's')).toBeUndefined();
    expect(arrayBufferEquality(undefined, 2)).toBeUndefined();
    expect(arrayBufferEquality(new Date(), new ArrayBuffer(2))).toBeUndefined();
  });

  test('returns false when given non-matching buffers', () => {
    const a = Uint8Array.from([2, 4]).buffer;
    const b = Uint16Array.from([1, 7]).buffer;
    expect(arrayBufferEquality(a, b)).toBe(false);
  });

  test('returns false when given matching buffers of different byte length', () => {
    const a = Uint8Array.from([1, 2]).buffer;
    const b = Uint16Array.from([1, 2]).buffer;
    expect(arrayBufferEquality(a, b)).toBe(false);
  });

  test('returns true when given matching buffers', () => {
    const a = Uint8Array.from([1, 2]).buffer;
    const b = Uint8Array.from([1, 2]).buffer;
    expect(arrayBufferEquality(a, b)).toBe(true);
  });

  test('returns true when given matching DataView', () => {
    const a = new DataView(Uint8Array.from([1, 2, 3]).buffer);
    const b = new DataView(Uint8Array.from([1, 2, 3]).buffer);
    expect(arrayBufferEquality(a, b)).toBe(true);
  });

  test('returns false when given non-matching DataView', () => {
    const a = new DataView(Uint8Array.from([1, 2, 3]).buffer);
    const b = new DataView(Uint8Array.from([3, 2, 1]).buffer);
    expect(arrayBufferEquality(a, b)).toBe(false);
  });

  test('returns true when given matching Float64Array', () => {
    const a = Float64Array.from(Array.from({length: 10}));
    const b = Float64Array.from(Array.from({length: 10}));
    expect(arrayBufferEquality(a, b)).toBe(true);
  });

  test('returns false when given non-matching Float64Array', () => {
    const a = Float64Array.from(Array.from({length: 10}));
    const b = Float64Array.from(Array.from({length: 100}));
    expect(arrayBufferEquality(a, b)).toBe(false);
  });

  test('returns true when given matching URL', () => {
    const a = new URL('https://jestjs.io/');
    const b = new URL('https://jestjs.io/');
    expect(equals(a, b)).toBe(true);
  });

  test('returns false when given non-matching URL', () => {
    const a = new URL('https://jestjs.io/docs/getting-started');
    const b = new URL('https://jestjs.io/docs/getting-started#using-babel');
    expect(equals(a, b)).toBe(false);
  });
});

describe('isError', () => {
  it('returns true for Error instances', () => {
    expect(isError(new Error('error'))).toBe(true);
  });

  it('returns false for non-errors instances', () => {
    expect(isError({message: 'error', name: 'Error'})).toBe(false);
    expect(isError('error')).toBe(false);
    expect(isError(null)).toBe(false);
  });

  it('handles cross-realm errors', () => {
    const context = createContext({});
    const otherRealmError = runInContext(
      `new class CustomError extends Error {
        get [Symbol.toStringTag]() {
          return "CustomError";
        }
      }`,
      context,
    );
    expect(isError(otherRealmError)).toBe(true);
  });
});

describe('jasmineUtils primitives comparison', () => {
  const falseCases: Array<[any, any]> = [
    [null, undefined],
    [null, 0],
    [false, 0],
    [false, ''],
  ];

  for (const [a, b] of falseCases) {
    test(`${JSON.stringify(a)} and ${JSON.stringify(b)} returns false`, () => {
      expect(equals(a, b)).toBe(false);
    });
  }

  const trueCases: Array<any> = [null, 0, false, '', undefined];

  for (const value of trueCases) {
    test(`${JSON.stringify(value)} returns true`, () => {
      expect(equals(value, value)).toBe(true);
    });
  }
});

describe('jasmineUtils boxed primitives comparison', () => {
  /* eslint-disable unicorn/new-for-builtins */
  test('compares boxed bigints by value', () => {
    expect(equals(Object(BigInt(1)), Object(BigInt(1)))).toBe(true);
    expect(equals(Object(BigInt(1)), Object(BigInt(2)))).toBe(false);
    expect(equals(Object(BigInt(1)), BigInt(1))).toBe(false);
  });

  test('compares boxed symbols by identity', () => {
    const symbol = Symbol('a');
    expect(equals(Object(symbol), Object(symbol))).toBe(true);
    expect(equals(Object(symbol), Object(Symbol('a')))).toBe(false);
    expect(equals(Object(symbol), symbol)).toBe(false);
  });
  /* eslint-enable */
});
