/*
Copyright (c) 2008-2016 Pivotal Labs

Permission is hereby granted, free of charge, to any person obtaining
a copy of this software and associated documentation files (the
"Software"), to deal in the Software without restriction, including
without limitation the rights to use, copy, modify, merge, publish,
distribute, sublicense, and/or sell copies of the Software, and to
permit persons to whom the Software is furnished to do so, subject to
the following conditions:

The above copyright notice and this permission notice shall be
included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE
LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION
OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION
WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

*/

import type {Tester, TesterContext} from './types';
import {isError} from './utils';

// `jest-matcher-utils` exports this symbol to let an object declare which of its
// properties are meant to be serialized, i.e. which ones are relevant when it is
// printed. It is looked up with `Symbol.for` so that both packages agree on the
// very same symbol without `@jest/expect-utils` depending on `jest-matcher-utils`.
// https://github.com/jestjs/jest/issues/15073
const SERIALIZABLE_PROPERTIES = Symbol.for('@jest/serializableProperties');

// Objects with their own comparison semantics must keep ignoring
// `SERIALIZABLE_PROPERTIES`: `Map`s and `Set`s are compared by `iterableEquality`,
// arrays by their items, `Error`s by their message, and so on.
const isBuiltInObject = (obj: object): boolean =>
  Array.isArray(obj) ||
  ArrayBuffer.isView(obj) ||
  obj instanceof ArrayBuffer ||
  obj instanceof Date ||
  obj instanceof Error ||
  obj instanceof Map ||
  obj instanceof Promise ||
  obj instanceof RegExp ||
  obj instanceof Set ||
  obj instanceof WeakMap ||
  obj instanceof WeakSet;

export type EqualsFunction = (
  a: unknown,
  b: unknown,
  customTesters?: Array<Tester>,
  strictCheck?: boolean,
) => boolean;

// Extracted out of jasmine 2.5.2
export const equals: EqualsFunction = (a, b, customTesters, strictCheck) => {
  customTesters ||= [];
  return eq(a, b, [], [], customTesters, strictCheck);
};

function isAsymmetric(obj: any) {
  return !!obj && isA('Function', obj.asymmetricMatch);
}

function asymmetricMatch(a: any, b: any) {
  const asymmetricA = isAsymmetric(a);
  const asymmetricB = isAsymmetric(b);

  if (asymmetricA && asymmetricB) {
    return undefined;
  }

  if (asymmetricA) {
    return a.asymmetricMatch(b);
  }

  if (asymmetricB) {
    return b.asymmetricMatch(a);
  }
}

// Equality function lovingly adapted from isEqual in
//   [Underscore](http://underscorejs.org)
function eq(
  a: any,
  b: any,
  aStack: Array<unknown>,
  bStack: Array<unknown>,
  customTesters: Array<Tester>,
  strictCheck: boolean | undefined,
): boolean {
  const asymmetricResult = asymmetricMatch(a, b);
  if (asymmetricResult !== undefined) {
    return asymmetricResult;
  }

  const testerContext: TesterContext = {equals};
  for (const item of customTesters) {
    const customTesterResult = item.call(testerContext, a, b, customTesters);
    if (customTesterResult !== undefined) {
      return customTesterResult;
    }
  }

  if (isError(a) && isError(b)) {
    return a.message === b.message;
  }

  if (Object.is(a, b)) {
    return true;
  }
  // A strict comparison is necessary because `null == undefined`.
  if (a === null || b === null) {
    return false;
  }
  const className = Object.prototype.toString.call(a);
  if (className !== Object.prototype.toString.call(b)) {
    return false;
  }
  switch (className) {
    case '[object Boolean]':
    case '[object String]':
    case '[object Number]':
    case '[object BigInt]':
    case '[object Symbol]':
      if (typeof a !== typeof b) {
        // One is a primitive, one a `new Primitive()`
        return false;
      }
      if (typeof a !== 'object' && typeof b !== 'object') {
        // both are proper primitives
        return false;
      }
      // both are `new Primitive()`s
      return Object.is(a.valueOf(), b.valueOf());
    case '[object Date]':
      // Coerce dates to numeric primitive values. Dates are compared by their
      // millisecond representations. Note that invalid dates with millisecond representations
      // of `NaN` are not equivalent.
      return +a === +b;
    // RegExps are compared by their source patterns and flags.
    case '[object RegExp]':
      return a.source === b.source && a.flags === b.flags;
    // URLs are compared by their href property which contains the entire url string.
    case '[object URL]':
      return a.href === b.href;
    // Matching Blobs and Files still need the key comparison below, which sees
    // added properties but not these prototype getters.
    case '[object Blob]':
      if (a.size !== b.size || a.type !== b.type) {
        return false;
      }
      break;
    case '[object File]':
      if (a.size !== b.size || a.type !== b.type || a.name !== b.name) {
        return false;
      }
      break;
  }
  if (typeof a !== 'object' || typeof b !== 'object') {
    return false;
  }

  // Use DOM3 method isEqualNode (IE>=9)
  if (isDomNode(a) && isDomNode(b)) {
    return a.isEqualNode(b);
  }

  // Used to detect circular references.
  let length = aStack.length;
  while (length--) {
    // Linear search. Performance is inversely proportional to the number of
    // unique nested structures.
    // circular references at same depth are equal
    // circular reference is not equal to non-circular one
    if (aStack[length] === a) {
      return bStack[length] === b;
    }
    if (bStack[length] === b) {
      return false;
    }
  }
  // Add the first object to the stack of traversed objects.
  aStack.push(a);
  bStack.push(b);
  // Recursively compare objects and arrays.
  // Compare array lengths to determine if a deep comparison is necessary.
  if (strictCheck && className === '[object Array]' && a.length !== b.length) {
    return false;
  }

  // Deep compare objects.
  const aKeys = keys(a, hasKey);
  let key;

  const bKeys = keys(b, hasKey);
  // Add keys corresponding to asymmetric matchers if they miss in non strict check mode
  if (!strictCheck) {
    for (let index = 0; index !== bKeys.length; ++index) {
      key = bKeys[index];
      if ((isAsymmetric(b[key]) || b[key] === undefined) && !hasKey(a, key)) {
        aKeys.push(key);
      }
    }
    for (let index = 0; index !== aKeys.length; ++index) {
      key = aKeys[index];
      if ((isAsymmetric(a[key]) || a[key] === undefined) && !hasKey(b, key)) {
        bKeys.push(key);
      }
    }
  }

  // Ensure that both objects contain the same number of properties before comparing deep equality.
  let size = aKeys.length;
  if (bKeys.length !== size) {
    return false;
  }

  while (size--) {
    key = aKeys[size];

    // Deep compare each member
    const canCompare =
      hasKey(b, key) ||
      (!strictCheck && (isAsymmetric(a[key]) || a[key] === undefined));

    if (
      !canCompare ||
      !eq(a[key], b[key], aStack, bStack, customTesters, strictCheck)
    ) {
      return false;
    }
  }
  // Remove the first object from the stack of traversed objects.
  aStack.pop();
  bStack.pop();

  return true;
}

function keys(obj: object, hasKey: (obj: object, key: string) => boolean) {
  const serializableProperties = getSerializableProperties(obj);
  const keys = [];
  for (const key in obj) {
    if (hasKey(obj, key) && isSerializableKey(key, serializableProperties)) {
      keys.push(key);
    }
  }
  return [
    ...keys,
    ...Object.getOwnPropertySymbols(obj).filter(
      symbol =>
        Object.getOwnPropertyDescriptor(obj, symbol)!.enumerable &&
        isSerializableKey(symbol, serializableProperties),
    ),
  ];
}

function isSerializableKey(
  key: string | symbol,
  serializableProperties: Array<string | symbol> | undefined,
) {
  return (
    serializableProperties === undefined || serializableProperties.includes(key)
  );
}

// Mirrors `getSerializableProperties` of `jest-matcher-utils`: an object is
// compared by all of its own enumerable properties unless it declares a list of
// `SERIALIZABLE_PROPERTIES`, in which case only the listed ones take part in the
// comparison. The declaration is inherited, so declaring it on a class prototype
// applies to every instance of that class.
function getSerializableProperties(
  obj: object,
): Array<string | symbol> | undefined {
  const serializableProperties: unknown = (obj as Record<string | symbol, any>)[
    SERIALIZABLE_PROPERTIES
  ];

  if (!Array.isArray(serializableProperties) || isBuiltInObject(obj)) {
    return;
  }

  return serializableProperties.filter(
    (key): key is string | symbol =>
      typeof key === 'string' || typeof key === 'symbol',
  );
}

function hasKey(obj: any, key: string | symbol) {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

export function isA<T>(typeName: string, value: unknown): value is T {
  return Object.prototype.toString.apply(value) === `[object ${typeName}]`;
}

function isDomNode(obj: any): boolean {
  return (
    obj !== null &&
    typeof obj === 'object' &&
    typeof obj.nodeType === 'number' &&
    typeof obj.nodeName === 'string' &&
    typeof obj.isEqualNode === 'function'
  );
}
