/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 */

import {isPrimitive} from '@jest/get-type';
import {isError as isNativeOrRealmError} from 'jest-util';
import {
  isImmutableList,
  isImmutableOrderedKeyed,
  isImmutableOrderedSet,
  isImmutableRecord,
  isImmutableUnorderedKeyed,
  isImmutableUnorderedSet,
} from './immutableUtils';
import {
  blobKeys,
  bufferBytes,
  equalBytes,
  equals,
  equalsInside,
  isA,
  isDetached,
  keys,
  readProperty,
  unreadable,
  viewBytes,
} from './jasmineUtils';
import type {Tester} from './types';

type GetPath = {
  hasEndProp?: boolean;
  endPropIsDefined?: boolean;
  lastTraversedObject: unknown;
  traversedPath: Array<string>;
  value?: unknown;
};

/**
 * Checks if `hasOwnProperty(object, key)` up the prototype chain, stopping at `Object.prototype`.
 */
const hasPropertyInObject = (object: object, key: string | symbol): boolean => {
  const shouldTerminate =
    !object || typeof object !== 'object' || object === Object.prototype;

  if (shouldTerminate) {
    return false;
  }

  return (
    Object.prototype.hasOwnProperty.call(object, key) ||
    hasPropertyInObject(Object.getPrototypeOf(object), key)
  );
};

// Retrieves an object's keys for evaluation by getObjectSubset. Leaves out
// non-enumerable symbols, such as the `Symbol.toStringTag` of a Set or Map.
export const getObjectKeys = (object: object): Array<string | symbol> =>
  keys(object);

export const getPath = (
  object: Record<string, any>,
  propertyPath: string | Array<string>,
): GetPath => {
  if (!Array.isArray(propertyPath)) {
    propertyPath = pathAsArray(propertyPath);
  }

  if (propertyPath.length > 0) {
    const lastProp = propertyPath.length === 1;
    const prop = propertyPath[0];
    const newObject = object[prop];

    if (!lastProp && (newObject === null || newObject === undefined)) {
      // This is not the last prop in the chain. If we keep recursing it will
      // hit a `can't access property X of undefined | null`. At this point we
      // know that the chain has broken and we can return right away.
      return {
        hasEndProp: false,
        lastTraversedObject: object,
        traversedPath: [],
      };
    }

    const result = getPath(newObject, propertyPath.slice(1));

    if (result.lastTraversedObject === null) {
      result.lastTraversedObject = object;
    }

    result.traversedPath.unshift(prop);

    if (lastProp) {
      // Does object have the property with an undefined value?
      // Although primitive values support bracket notation (above)
      // they would throw TypeError for in operator (below).
      result.endPropIsDefined = !isPrimitive(object) && prop in object;
      result.hasEndProp = newObject !== undefined || result.endPropIsDefined;

      if (!result.hasEndProp) {
        result.traversedPath.shift();
      }
    }

    return result;
  }

  return {
    lastTraversedObject: null,
    traversedPath: [],
    value: object,
  };
};

// Strip properties from object that are not present in the subset. Useful for
// printing the diff for toMatchObject() without adding unrelated noise.
/* eslint-disable @typescript-eslint/explicit-module-boundary-types */
export const getObjectSubset = (
  object: any,
  subset: any,
  customTesters: Array<Tester> = [],
  seenReferences: WeakMap<object, Map<object, any>> = new WeakMap(),
): any => {
  /* eslint-enable @typescript-eslint/explicit-module-boundary-types */
  if (Array.isArray(object)) {
    if (Array.isArray(subset) && subset.length === object.length) {
      const seenSubsets = seenReferences.get(object) ?? new Map<object, any>();
      if (seenSubsets.has(subset)) {
        return seenSubsets.get(subset);
      }

      // The map method returns correct subclass of subset.
      const trimmed = subset.map(() => undefined);
      seenReferences.set(object, seenSubsets.set(subset, trimmed));
      for (const [index, item] of subset.entries()) {
        if (index in subset) {
          trimmed[index] = getObjectSubset(
            object[index],
            item,
            customTesters,
            seenReferences,
          );
        }
      }
      for (const key of getObjectKeys(subset)) {
        if (!isIndex(key) && hasPropertyInObject(object, key)) {
          Reflect.set(
            trimmed,
            key,
            getObjectSubset(
              Reflect.get(object, key),
              Reflect.get(subset, key),
              customTesters,
              seenReferences,
            ),
          );
        }
      }
      return trimmed;
    }
  } else if (isBinaryData(object) && isBinaryData(subset)) {
    // Binary data is compared as a whole value, so it has no subset to print.
    // Data that matches can still have another class - a `Buffer` and a
    // `Uint8Array` - which prints as a difference, so report the expected
    // value for data that matches. A subset that is not binary data picks
    // properties instead, and is trimmed below like any other object.
    return equals(object, subset, customTesters) ? subset : object;
  } else if (object instanceof Date) {
    // A date is compared as a whole value, so it has no subset to print.
    return object;
  } else if (isObject(object) && isObject(subset)) {
    // The same object can be compared with several subsets, which pick different
    // properties, so only the pair identifies a circular reference.
    const seenSubsets = seenReferences.get(object) ?? new Map<object, any>();
    if (seenSubsets.has(subset)) {
      return seenSubsets.get(subset);
    }

    if (
      equals(object, subset, [
        ...customTesters,
        iterableEquality,
        subsetEquality,
      ])
    ) {
      // Avoid unnecessary copy which might return Object instead of subclass.
      return subset;
    }

    const trimmed: any = {};
    seenReferences.set(object, seenSubsets.set(subset, trimmed));

    for (const key of getObjectKeys(object)) {
      if (!hasPropertyInObject(subset, key)) {
        continue;
      }

      const expected = readProperty(subset, key);
      if (expected === unreadable) {
        continue;
      }
      trimmed[key] = getObjectSubset(
        object[key],
        expected,
        customTesters,
        seenReferences,
      );
    }

    if (getObjectKeys(trimmed).length > 0) {
      return trimmed;
    }
    seenSubsets.set(subset, object);
  }
  return object;
};

const IteratorSymbol = Symbol.iterator;

const hasIterator = (object: any) =>
  !!(object != null && object[IteratorSymbol]);

const isObject = (a: any) => a !== null && typeof a === 'object';

/* eslint-disable @typescript-eslint/explicit-module-boundary-types */
export const iterableEquality = (
  a: any,
  b: any,
  customTesters: Array<Tester> = [],
  /* eslint-enable @typescript-eslint/explicit-module-boundary-types */
  aStack: Array<any> = [],
  bStack: Array<any> = [],
): boolean | undefined => {
  if (
    typeof a !== 'object' ||
    typeof b !== 'object' ||
    Array.isArray(a) ||
    Array.isArray(b) ||
    ArrayBuffer.isView(a) ||
    ArrayBuffer.isView(b) ||
    !hasIterator(a) ||
    !hasIterator(b)
  ) {
    return undefined;
  }
  if (a.constructor !== b.constructor) {
    // Same cross-realm constructor check as typeEquality — see #14011.
    // https://github.com/jestjs/jest/issues/14011
    if (
      a.constructor == null ||
      b.constructor == null ||
      a.constructor.name !== b.constructor.name ||
      !isNativeFunction(a.constructor) ||
      !isNativeFunction(b.constructor)
    ) {
      return false;
    }
  }
  let length = aStack.length;
  while (length--) {
    // Linear search. Performance is inversely proportional to the number of
    // unique nested structures.
    // circular references at same depth are equal
    // circular reference is not equal to non-circular one
    if (aStack[length] === a) {
      return bStack[length] === b;
    }
  }
  aStack.push(a);
  bStack.push(b);

  // Rebuild the tester from the original list at each depth. Reusing the
  // parent's wrapper would compare nested cycles against a stale stack.
  const iterableEqualityWithStack = (a: any, b: any) =>
    iterableEquality(a, b, customTesters, [...aStack], [...bStack]);

  const filteredCustomTesters: Array<Tester> = [
    ...customTesters.filter(t => t !== iterableEquality),
    iterableEqualityWithStack,
  ];

  if (a.size !== undefined) {
    if (a.size !== b.size) {
      return false;
    }
    if (isA<Set<unknown>>('Set', a) || isImmutableUnorderedSet(a)) {
      let allFound = true;
      for (const aValue of a) {
        if (b.has(aValue)) {
          continue;
        }

        let has = false;
        for (const bValue of b) {
          const isEqual = equals(aValue, bValue, filteredCustomTesters);
          if (isEqual === true) {
            has = true;
          }
        }

        if (has === false) {
          allFound = false;
          break;
        }
      }
      // Remove the first value from the stack of traversed values.
      aStack.pop();
      bStack.pop();
      return allFound;
    }
    if (isA<Map<unknown, unknown>>('Map', a) || isImmutableUnorderedKeyed(a)) {
      let allFound = true;
      for (const aEntry of a) {
        if (
          b.has(aEntry[0]) &&
          equals(aEntry[1], b.get(aEntry[0]), filteredCustomTesters)
        ) {
          continue;
        }

        let has = false;
        for (const bEntry of b) {
          const matchedKey = equals(
            aEntry[0],
            bEntry[0],
            filteredCustomTesters,
          );

          let matchedValue = false;
          if (matchedKey === true) {
            matchedValue = equals(aEntry[1], bEntry[1], filteredCustomTesters);
          }
          if (matchedValue === true) {
            has = true;
          }
        }

        if (has === false) {
          allFound = false;
          break;
        }
      }
      // Remove the first value from the stack of traversed values.
      aStack.pop();
      bStack.pop();
      return allFound;
    }
  }

  let aIterator: Iterator<unknown>;
  let bIterator: Iterator<unknown>;
  try {
    aIterator = a[IteratorSymbol]();
    bIterator = b[IteratorSymbol]();
    // Calling next() twice on the same iterator would compare consecutive values.
    if (a === b && aIterator === bIterator) {
      aStack.pop();
      bStack.pop();
      return true;
    }
  } catch {
    // If the iterator factory itself throws (e.g. a TypedArray method used as
    // [Symbol.iterator] on a plain object), we cannot compare as iterables.
    // Return undefined so equals() falls through to Object.is / property checks.
    aStack.pop();
    bStack.pop();
    return undefined;
  }

  let aStep = aIterator.next();
  while (!aStep.done) {
    const bStep = bIterator.next();
    if (
      bStep.done ||
      !equals(aStep.value, bStep.value, filteredCustomTesters)
    ) {
      return false;
    }
    aStep = aIterator.next();
  }
  if (!bIterator.next().done) {
    return false;
  }

  if (
    !isImmutableList(a) &&
    !isImmutableOrderedKeyed(a) &&
    !isImmutableOrderedSet(a) &&
    !isImmutableRecord(a)
  ) {
    // `equalsInside` adds to these, so they always have all the parents.
    const aParents = [...aStack];
    const bParents = [...bStack];
    // `iterableEquality` only looks for circular references in `a`.
    const propertyTester = (aValue: any, bValue: any) => {
      let index = aParents.length;
      while (index--) {
        if (aParents[index] === aValue || bParents[index] === bValue) {
          return aParents[index] === aValue && bParents[index] === bValue;
        }
      }
      return iterableEquality(
        aValue,
        bValue,
        customTesters,
        [...aParents],
        [...bParents],
      );
    };
    // `toMatchObject` has a tester after `iterableEquality`, so the order matters.
    const propertyTesters: Array<Tester> = [];
    // `sparseArrayEquality` is only for the outermost array.
    const arrayItemTesters: Array<Tester> = [];
    const sparseArrayTester = (aValue: unknown, bValue: unknown) =>
      compareSparseArrays(aValue, bValue, () =>
        equalsInside(
          aValue,
          bValue,
          aParents,
          bParents,
          arrayItemTesters,
          true,
        ),
      );
    let hasPropertyTester = false;
    for (const tester of customTesters) {
      if (tester === sparseArrayEquality) {
        propertyTesters.push(sparseArrayTester);
      } else if (tester === iterableEquality) {
        propertyTesters.push(propertyTester);
        arrayItemTesters.push(propertyTester);
        hasPropertyTester = true;
      } else {
        propertyTesters.push(tester);
        arrayItemTesters.push(tester);
      }
    }
    if (!hasPropertyTester) {
      propertyTesters.push(propertyTester);
      arrayItemTesters.push(propertyTester);
    }

    // Own properties can be added in any order. This uses loops, because a test
    // can mock the methods of arrays.
    let remainingKeys = 0;
    for (const key of keys(b)) {
      if (key !== IteratorSymbol) {
        remainingKeys++;
      }
    }
    for (const key of keys(a)) {
      if (key === IteratorSymbol) {
        continue;
      }
      if (
        !Object.prototype.propertyIsEnumerable.call(b, key) ||
        !equalsInside(a[key], b[key], aParents, bParents, propertyTesters)
      ) {
        return false;
      }
      remainingKeys--;
    }
    if (remainingKeys !== 0) {
      return false;
    }
  }

  // Remove the first value from the stack of traversed values.
  aStack.pop();
  bStack.pop();
  return true;
};

// The bytes of binary data are in an internal slot, so `getObjectKeys` sees
// either nothing at all or one key per element.
const isBinaryData = (a: object) =>
  isA('ArrayBuffer', a) || isA('SharedArrayBuffer', a) || ArrayBuffer.isView(a);

const isObjectWithKeys = (a: any): a is object =>
  isObject(a) &&
  !(a instanceof Error) &&
  !Array.isArray(a) &&
  !(a instanceof Date) &&
  !isA('RegExp', a) &&
  !(a instanceof Set) &&
  !(a instanceof Map) &&
  !isBinaryData(a);

// URL, Blob and File store state in prototype getters that `getObjectKeys` misses.
const getSubsetKeys = (subset: object): Array<string | symbol> => {
  const className = Object.prototype.toString.call(subset);
  const getterKeys =
    className === '[object URL]' ? ['href'] : (blobKeys[className] ?? []);

  return [...getterKeys.filter(key => key in subset), ...getObjectKeys(subset)];
};

const MAX_ARRAY_LENGTH = 2 ** 32 - 1;

const isIndex = (key: string | symbol) =>
  typeof key === 'string' &&
  /^(?:0|[1-9]\d*)$/.test(key) &&
  Number(key) < MAX_ARRAY_LENGTH;

const isArraySubset = (
  array: Array<unknown>,
  subset: Array<unknown>,
  customTesters: Array<Tester>,
): boolean =>
  getObjectKeys(subset).every(key => {
    const expected = Reflect.get(subset, key);
    // `subsetEquality` matches `undefined` with `{}`, but a missing item does not match it.
    return hasPropertyInObject(array, key)
      ? equals(Reflect.get(array, key), expected, customTesters)
      : equals(undefined, expected);
  }) &&
  getObjectKeys(array).every(
    key =>
      hasPropertyInObject(subset, key) ||
      !isIndex(key) ||
      equals(Reflect.get(array, key), undefined, customTesters),
  );

export const subsetEquality = (
  object: unknown,
  subset: unknown,
  customTesters: Array<Tester> = [],
): boolean | undefined => {
  const filteredCustomTesters = customTesters.filter(t => t !== subsetEquality);

  // subsetEquality needs to keep track of the references
  // it has already visited to avoid infinite loops in case
  // there are circular references in the subset passed to it.
  const subsetEqualityWithContext =
    (seenReferences: WeakMap<object, unknown> = new WeakMap()) =>
    (object: any, subset: any): boolean | undefined => {
      const areDifferentArrays =
        Array.isArray(object) && Array.isArray(subset) && object !== subset;
      if (!areDifferentArrays && !isObjectWithKeys(subset)) {
        return undefined;
      }

      if (seenReferences.has(subset)) {
        // This pair is already being compared further up, which decides the result.
        return seenReferences.get(subset) === object ? true : undefined;
      }
      seenReferences.set(subset, object);

      if (areDifferentArrays) {
        const isSubset = isArraySubset(object, subset, [
          ...filteredCustomTesters,
          subsetEqualityWithContext(seenReferences),
        ]);
        seenReferences.delete(subset);
        return isSubset;
      }

      const matchResult = getSubsetKeys(subset).every(key => {
        if (object == null) {
          return false;
        }
        const expected = readProperty(subset, key);
        if (!hasPropertyInObject(object, key)) {
          return false;
        }

        const received = readProperty(object, key);
        if (expected === unreadable || received === unreadable) {
          return received === expected;
        }

        const trackReference = isObjectWithKeys(expected);
        if (trackReference && seenReferences.has(expected)) {
          return (
            seenReferences.get(expected) === received ||
            equals(received, expected, filteredCustomTesters)
          );
        }
        const result = equals(received, expected, [
          ...filteredCustomTesters,
          subsetEqualityWithContext(seenReferences),
        ]);
        // The main goal of using seenReference is to avoid circular node on tree.
        // It will only happen within a parent and its child, not a node and nodes next to it (same level)
        // We should keep the reference for a parent and its child only
        // Thus we should delete the reference immediately so that it doesn't interfere
        // other nodes within the same level on tree.
        if (trackReference) {
          seenReferences.delete(expected);
        }
        return result;
      });
      seenReferences.delete(subset);
      return matchResult;
    };

  return subsetEqualityWithContext()(object, subset);
};

// Returns true if `fn` is a native function (its toString contains "[native code]").
function isNativeFunction(fn: unknown): boolean {
  return (
    typeof fn === 'function' &&
    Function.prototype.toString.call(fn).includes('[native code]')
  );
}

// eslint-disable-next-line @typescript-eslint/explicit-module-boundary-types
export const typeEquality = (a: any, b: any): boolean | undefined => {
  if (
    a == null ||
    b == null ||
    a.constructor === b.constructor ||
    // Since Jest globals are different from Node globals,
    // constructors are different even between arrays when comparing properties of mock objects.
    // Both of them should be able to compare correctly when they are array-to-array.
    // https://github.com/jestjs/jest/issues/2549
    (Array.isArray(a) && Array.isArray(b))
  ) {
    return undefined;
  }

  // structuredClone (and other cross-realm calls) return objects whose
  // constructors come from a different VM context, so identity checks fail.
  // Fall back to comparing constructor names for native built-ins only —
  // user-defined classes still need identity equality.
  // https://github.com/jestjs/jest/issues/14011
  if (
    a.constructor != null &&
    b.constructor != null &&
    a.constructor.name === b.constructor.name &&
    isNativeFunction(a.constructor) &&
    isNativeFunction(b.constructor)
  ) {
    return undefined;
  }

  return false;
};

export const arrayBufferEquality = (
  a: unknown,
  b: unknown,
): boolean | undefined => {
  // The bytes of a detached buffer are gone and reading them throws, so two
  // detached buffers hold the same nothing.
  if (isArrayBuffer(a) && isArrayBuffer(b)) {
    if (isDetached(a) || isDetached(b)) {
      return isDetached(a) && isDetached(b);
    }

    const aBytes = bufferBytes(a);
    const bBytes = bufferBytes(b);

    // An object that only carries the tag holds no bytes for this tester to
    // compare, so leave it to the key comparison.
    return aBytes && bBytes ? equalBytes(aBytes, bBytes) : undefined;
  }

  if (ArrayBuffer.isView(a) && ArrayBuffer.isView(b)) {
    if (isDetached(a.buffer) || isDetached(b.buffer)) {
      return isDetached(a.buffer) && isDetached(b.buffer);
    }

    const aBytes = viewBytes(a);
    const bBytes = viewBytes(b);

    // A view that no longer fits its buffer has no bytes to read either.
    return aBytes && bBytes ? equalBytes(aBytes, bBytes) : undefined;
  }

  return undefined;
};

function isArrayBuffer(obj: unknown): obj is ArrayBuffer {
  return Object.prototype.toString.call(obj) === '[object ArrayBuffer]';
}

const compareSparseArrays = (
  a: unknown,
  b: unknown,
  compareItems: () => boolean,
): boolean | undefined => {
  if (!Array.isArray(a) || !Array.isArray(b)) {
    return undefined;
  }

  // Holes have no key, but named properties can be added in any order.
  const aKeys = keys(a);
  return (
    aKeys.length === keys(b).length &&
    aKeys.every(key => Object.prototype.propertyIsEnumerable.call(b, key)) &&
    compareItems()
  );
};

export const sparseArrayEquality = (
  a: unknown,
  b: unknown,
  customTesters: Array<Tester> = [],
): boolean | undefined =>
  compareSparseArrays(a, b, () =>
    equals(
      a,
      b,
      customTesters.filter(t => t !== sparseArrayEquality),
      true,
    ),
  );

export const partition = <T>(
  items: Array<T>,
  predicate: (arg: T) => boolean,
): [Array<T>, Array<T>] => {
  const result: [Array<T>, Array<T>] = [[], []];

  for (const item of items) result[predicate(item) ? 0 : 1].push(item);

  return result;
};

export const pathAsArray = (propertyPath: string): Array<any> => {
  const properties: Array<string> = [];

  if (propertyPath === '') {
    properties.push('');
    return properties;
  }

  // will match everything that's not a dot or a bracket, and "" for consecutive dots.
  const pattern = /[^.[\]]+|(?=\.(?:\.|$))/g;

  // Because the regex won't match a dot in the beginning of the path, if present.
  if (propertyPath[0] === '.') {
    properties.push('');
  }

  propertyPath.replaceAll(pattern, match => {
    properties.push(match);
    return match;
  });

  return properties;
};

// Copied from https://github.com/graingert/angular.js/blob/a43574052e9775cbc1d7dd8a086752c979b0f020/src/Angular.js#L685-L693
export const isError = (value: unknown): value is Error => {
  switch (Object.prototype.toString.call(value)) {
    case '[object Error]':
    case '[object Exception]':
    case '[object DOMException]':
      return true;
    default:
      return value instanceof Error || isNativeOrRealmError(value);
  }
};

export function emptyObject(obj: unknown): boolean {
  return (
    typeof obj === 'object' && obj !== null && Object.keys(obj).length === 0
  );
}

const MULTILINE_REGEXP = /[\n\r]/;

export const isOneline = (expected: unknown, received: unknown): boolean =>
  typeof expected === 'string' &&
  typeof received === 'string' &&
  (!MULTILINE_REGEXP.test(expected) || !MULTILINE_REGEXP.test(received));
