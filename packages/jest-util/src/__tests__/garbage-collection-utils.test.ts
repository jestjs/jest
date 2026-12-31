/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  deleteProperties,
  initializeGarbageCollectionUtils,
  protectProperties,
} from '../garbage-collection-utils';

const omit = require('lodash').omit;

// `Object.prototype` itself gets protected, so a plain object inherits that
// protection and would not be walked at all.
const makeUnprotectedObject = <T extends object>(properties: T) =>
  Object.assign(Object.create(null) as T, properties);

it('protection symbol doesnt leak', () => {
  const obj = {a: 1, b: 2};
  protectProperties(obj);
  expect(obj).toStrictEqual(obj);
  expect(omit(obj, 'a')).toStrictEqual({b: 2});
  expect({b: 2}).toStrictEqual(omit(obj, 'a'));
});

describe('protectProperties', () => {
  it('does not resolve accessors while protecting nested values', () => {
    let resolutions = 0;
    const obj = Object.create(null) as {lazy: unknown};
    Object.defineProperty(obj, 'lazy', {
      configurable: true,
      enumerable: true,
      get() {
        resolutions++;
        return {};
      },
    });

    protectProperties(obj);

    expect(resolutions).toBe(0);
  });

  it('skips values that cannot be inspected', () => {
    const throwOnInspection = () => {
      throw new Error('cannot inspect');
    };
    const obj = makeUnprotectedObject({
      nested: new Proxy(Object.create(null), {
        defineProperty: throwOnInspection,
        getOwnPropertyDescriptor: throwOnInspection,
        has: throwOnInspection,
        ownKeys: throwOnInspection,
      }),
    });

    expect(() => protectProperties(obj)).not.toThrow();
  });
});

describe('protectProperties in off mode', () => {
  const symbols = [
    Symbol.for('$$jest-deletion-mode'),
    Symbol.for('$$jest-had-deletions'),
  ];
  let previousValues: Array<unknown>;

  beforeEach(() => {
    previousValues = symbols.map(symbol => Reflect.get(globalThis, symbol));
    for (const symbol of symbols) {
      Reflect.deleteProperty(globalThis, symbol);
    }
  });

  afterEach(() => {
    for (const [index, symbol] of symbols.entries()) {
      Reflect.set(globalThis, symbol, previousValues[index]);
    }
  });

  it('does nothing if no other mode was used', () => {
    initializeGarbageCollectionUtils(globalThis, 'off');

    expect(protectProperties(makeUnprotectedObject({a: 1}))).toBe(false);
  });

  it('protects the value from an older version of Jest, which only sets the mode', () => {
    Reflect.set(globalThis, symbols[0], 'on');
    initializeGarbageCollectionUtils(globalThis, 'off');

    expect(protectProperties(makeUnprotectedObject({a: 1}))).toBe(true);
  });

  it.each(['on', 'soft'] as const)(
    'protects the value from an environment in %s mode',
    mode => {
      initializeGarbageCollectionUtils(globalThis, mode);
      initializeGarbageCollectionUtils(globalThis, 'off');
      const value = makeUnprotectedObject({a: 1});

      expect(protectProperties(value)).toBe(true);
      deleteProperties(value, 'on');

      expect(value.a).toBe(1);
    },
  );
});

describe('initializeGarbageCollectionUtils', () => {
  let globalObject: typeof globalThis;

  beforeEach(() => {
    globalObject = {} as typeof globalThis;
  });

  it('defaults to soft when no mode is given', () => {
    expect(initializeGarbageCollectionUtils(globalObject)).toBe('soft');
  });

  it('replaces the initialized mode', () => {
    const mode = Symbol.for('$$jest-deletion-mode');
    initializeGarbageCollectionUtils(globalObject, 'on');

    expect(initializeGarbageCollectionUtils(globalObject, 'off')).toBe('off');
    expect(Reflect.get(globalObject, mode)).toBe('off');

    expect(initializeGarbageCollectionUtils(globalObject)).toBe('soft');
    expect(Reflect.get(globalObject, mode)).toBe('soft');
  });
});

describe('deleteProperties in soft mode', () => {
  const deletionModeSymbol = Symbol.for('$$jest-deletion-mode');
  let previousMode: unknown;
  let emitWarning: jest.Spied<typeof process.emitWarning>;

  beforeEach(() => {
    previousMode = Reflect.get(globalThis, deletionModeSymbol);
    Reflect.set(globalThis, deletionModeSymbol, 'soft');
    emitWarning = jest
      .spyOn(process, 'emitWarning')
      .mockImplementation(() => {});
  });

  afterEach(() => {
    emitWarning.mockRestore();
    Reflect.set(globalThis, deletionModeSymbol, previousMode);
  });

  it('does not walk the keys of a value that inherits full protection', () => {
    const prototype = Object.create(null);
    protectProperties(prototype);
    let walks = 0;
    const value = new Proxy(Object.assign(Object.create(prototype), {foo: 1}), {
      ownKeys(target) {
        walks++;
        return Reflect.ownKeys(target);
      },
    });

    deleteProperties(value);

    expect(walks).toBe(0);
  });

  it('keeps data properties writable', () => {
    const obj = makeUnprotectedObject({foo: 'bar'});
    deleteProperties(obj);

    obj.foo = 'baz';

    expect(obj.foo).toBe('baz');
  });

  it('keeps inherited writes on the derived object', () => {
    const base = makeUnprotectedObject({foo: 'bar'});
    const derived: typeof base = Object.create(base);
    deleteProperties(base);

    derived.foo = 'baz';

    expect(derived.foo).toBe('baz');
    expect(base.foo).toBe('bar');
  });

  it('ignores writes to read-only data properties', () => {
    const obj = Object.create(null) as {foo: string};
    Object.defineProperty(obj, 'foo', {configurable: true, value: 'bar'});
    deleteProperties(obj);

    Reflect.set(obj, 'foo', 'baz');

    expect(obj.foo).toBe('bar');
  });

  it('calls accessors on the object they are accessed on', () => {
    const obj = Object.create(null, {
      stored: {configurable: true, value: 1, writable: true},
      value: {
        configurable: true,
        get() {
          return this.stored;
        },
        set(value: number) {
          this.stored = value;
        },
      },
    });
    deleteProperties(obj);

    expect(obj.value).toBe(1);

    obj.value = 2;

    expect(obj.stored).toBe(2);
    expect(obj.value).toBe(2);
  });

  it('leaves arrays as they are', () => {
    const array = Object.setPrototypeOf(['foo'], null) as Array<string>;

    deleteProperties(array);

    expect(array[0]).toBe('foo');
    expect(emitWarning).not.toHaveBeenCalled();
  });
});

describe('deleteProperties in on mode', () => {
  const deletionModeSymbol = Symbol.for('$$jest-deletion-mode');
  let previousMode: unknown;

  beforeEach(() => {
    previousMode = Reflect.get(globalThis, deletionModeSymbol);
    Reflect.set(globalThis, deletionModeSymbol, 'on');
  });

  afterEach(() => {
    Reflect.set(globalThis, deletionModeSymbol, previousMode);
  });

  // Arrays inherit the protection of `Object.prototype`, like plain objects.
  const makeUnprotectedArray = (elements: Array<unknown>) =>
    Object.setPrototypeOf(elements, null) as Array<unknown>;

  it('deletes the elements and other properties of an array', () => {
    const array = makeUnprotectedArray(['foo', 'bar']);
    Object.assign(array, {extra: 'baz'});

    deleteProperties(array);

    expect(Reflect.ownKeys(array)).toEqual(['length']);
  });

  it('does not delete the elements of an array one by one', () => {
    let deletions = 0;
    const array = new Proxy(makeUnprotectedArray(['foo', 'bar']), {
      deleteProperty(target, key) {
        deletions++;
        return Reflect.deleteProperty(target, key);
      },
    });

    deleteProperties(array);

    expect(array[0]).toBeUndefined();
    expect(deletions).toBe(0);
  });

  it('deletes the elements of a proxied array that rejects writes', () => {
    const array = new Proxy(makeUnprotectedArray(['foo', 'bar']), {
      set() {
        throw new Error('cannot write');
      },
    });

    deleteProperties(array);

    expect(Reflect.ownKeys(array)).toEqual(['length']);
  });

  it('deletes the elements of an array with a read-only length', () => {
    const array = makeUnprotectedArray(['foo', 'bar']);
    Object.defineProperty(array, 'length', {writable: false});

    deleteProperties(array);

    expect(Reflect.ownKeys(array)).toEqual(['length']);
  });

  it('keeps only the protected elements of an array', () => {
    const array = makeUnprotectedArray(['foo', 'bar']);
    protectProperties(array, ['0' as unknown as number]);

    deleteProperties(array);

    expect(array[0]).toBe('foo');
    expect(array[1]).toBeUndefined();
  });

  it('leaves arrays as they are if the given mode is soft', () => {
    const array = makeUnprotectedArray(['foo']);

    deleteProperties(array, 'soft');

    expect(array).toHaveLength(1);
    expect(array[0]).toBe('foo');
  });

  it('keeps all elements of a fully protected array', () => {
    const array = makeUnprotectedArray(['foo', 'bar']);
    protectProperties(array);

    deleteProperties(array);

    expect(array).toHaveLength(2);
    expect(array[0]).toBe('foo');
    expect(array[1]).toBe('bar');
  });
});
