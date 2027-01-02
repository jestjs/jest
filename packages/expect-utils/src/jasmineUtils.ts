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

// For values inside of objects that are already being compared. Both lists must
// have the same length. They get the objects in `a` and `b`, and are needed to
// detect circular references.
export const equalsInside = (
  a: unknown,
  b: unknown,
  aParents: Array<unknown>,
  bParents: Array<unknown>,
  customTesters: Array<Tester>,
  strictCheck = false,
): boolean => eq(a, b, aParents, bParents, customTesters, strictCheck);

function isAsymmetric(obj: any) {
  if (!obj) {
    return false;
  }
  // Few values have this property, and `isA` is slow to call for every value.
  const asymmetricMatch = obj.asymmetricMatch;
  return asymmetricMatch != null && isA('Function', asymmetricMatch);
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
    case '[object File]': {
      const metadataKeys = blobKeys[className];
      for (const key of metadataKeys) {
        if (readProperty(a, key) !== readProperty(b, key)) {
          return false;
        }
      }
      break;
    }
    // Binary data holds its bytes in an internal slot, which the key
    // comparison below cannot see. That comparison still runs, so properties
    // added to the buffer or the view are compared as on any other object.
    case '[object ArrayBuffer]':
    case '[object SharedArrayBuffer]': {
      if (!sameBytes(bufferBytes(a), bufferBytes(b))) {
        return false;
      }
      break;
    }
    case '[object DataView]': {
      if (!sameBytes(viewBytes(a), viewBytes(b))) {
        return false;
      }
      break;
    }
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
  const aKeys = keys(a);
  let key;

  const bKeys = keys(b);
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

// Own enumerable keys, including symbols.
export function keys(obj: object): Array<string | symbol> {
  const keys: Array<string | symbol> = [];
  // Not `Object.keys`, because a test can mock it.
  for (const key in obj) {
    if (hasKey(obj, key)) {
      keys.push(key);
    }
  }
  for (const symbol of Object.getOwnPropertySymbols(obj)) {
    // A proxy can list a symbol that it has no descriptor for.
    if (Object.getOwnPropertyDescriptor(obj, symbol)?.enumerable) {
      keys.push(symbol);
    }
  }
  return keys;
}

function hasKey(obj: any, key: string | symbol) {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

export function isA<T>(typeName: string, value: unknown): value is T {
  return Object.prototype.toString.apply(value) === `[object ${typeName}]`;
}

// Only an `ArrayBuffer` can be detached; a `SharedArrayBuffer` cannot.
export function isDetached(buffer: ArrayBufferLike): boolean {
  return 'detached' in buffer && buffer.detached;
}

// A tag says what a value calls itself, not that it holds bytes: any object can
// carry `Symbol.toStringTag`, a detached buffer has given its bytes away, and a
// view stops fitting its buffer once that buffer shrinks below it. Reading the
// bytes is the only way to tell, so these return `undefined` when there are
// none to read.
export function bufferBytes(buffer: unknown): Uint8Array | undefined {
  try {
    // `DataView` takes nothing but a buffer that still holds its bytes, so this
    // throws both for an object that only carries the tag and for a buffer that
    // has given its bytes away. `Uint8Array` would accept either as a plain
    // array-like and read no bytes at all.
    const view = new DataView(buffer as ArrayBufferLike);
    return new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
  } catch {
    return undefined;
  }
}

export function viewBytes(view: unknown): Uint8Array | undefined {
  if (!ArrayBuffer.isView(view)) {
    return undefined;
  }

  try {
    return new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
  } catch {
    return undefined;
  }
}

function sameBytes(
  a: Uint8Array | undefined,
  b: Uint8Array | undefined,
): boolean {
  if (a === undefined || b === undefined) {
    // Two values with no bytes to read hold the same nothing, and the key
    // comparison that follows decides the rest.
    return a === b;
  }

  return equalBytes(a, b);
}

export function equalBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.byteLength !== b.byteLength) {
    return false;
  }

  for (let i = 0; i < a.byteLength; i++) {
    if (a[i] !== b[i]) {
      return false;
    }
  }

  return true;
}

export const blobKeys: Record<string, Array<string>> = {
  '[object Blob]': ['size', 'type'],
  '[object File]': ['size', 'type', 'name'],
};

export const unreadable = Symbol('unreadable');

export function readProperty(object: object, key: string | symbol): unknown {
  try {
    return Reflect.get(object, key);
  } catch (error) {
    // A mock created with Object.create(File.prototype) inherits the getters
    // without the internal state needed to read them.
    if (
      typeof key === 'string' &&
      isError(error) &&
      error.name === 'TypeError' &&
      !hasKey(object, key) &&
      blobKeys[Object.prototype.toString.call(object)]?.includes(key)
    ) {
      return unreadable;
    }
    throw error;
  }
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
