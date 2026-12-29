/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

const EMPTY = new Set<string>();

export type DeepCyclicCopyOptions = {
  blacklist?: Set<string>;
  keepPrototype?: boolean;
};

export default function deepCyclicCopy<T>(
  value: T,
  options?: DeepCyclicCopyOptions,
  cycles = new WeakMap<any, any>(),
): T {
  return copyValue(
    value,
    options?.keepPrototype ?? false,
    options?.blacklist ?? EMPTY,
    cycles,
  );
}

function copyValue<T>(
  value: T,
  keepPrototype: boolean,
  blacklist: Set<string>,
  cycles: WeakMap<any, any>,
): T {
  if (typeof value !== 'object' || value === null || Buffer.isBuffer(value)) {
    return value;
  }
  const existingCopy = cycles.get(value);
  if (existingCopy !== undefined) {
    return existingCopy;
  }
  if (Array.isArray(value)) {
    return copyArray(value, keepPrototype, cycles);
  }
  return copyObject(value, keepPrototype, blacklist, cycles);
}

function copyObject<T extends object>(
  object: T,
  keepPrototype: boolean,
  blacklist: Set<string>,
  cycles: WeakMap<any, any>,
): T {
  const newObject = keepPrototype
    ? Object.create(Object.getPrototypeOf(object))
    : {};

  cycles.set(object, newObject);

  for (const key of Reflect.ownKeys(object)) {
    const descriptor = Reflect.getOwnPropertyDescriptor(object, key);
    if (!descriptor) {
      continue;
    }

    // V8 defines `stack` as a getter that returns `undefined` on the copy, and
    // that keeps the realm of the error, such as a test file's, in memory.
    if (
      key === 'stack' &&
      descriptor.get &&
      Object.prototype.toString.call(object) === '[object Error]'
    ) {
      delete descriptor.get;
      delete descriptor.set;
      descriptor.value = Reflect.get(object, key);
      descriptor.writable = true;
    }

    // A property with a symbol key is copied as it is.
    if (typeof key === 'string') {
      if (blacklist.has(key)) {
        continue;
      }
      if (descriptor.value !== undefined) {
        descriptor.value = copyValue(
          descriptor.value,
          keepPrototype,
          EMPTY,
          cycles,
        );
      }
      descriptor.configurable = true;
      // Assignment equals `defineProperty` here: the copy is a new plain
      // object, and `Object.prototype` has a setter for `__proto__` only.
      if (
        !keepPrototype &&
        key !== '__proto__' &&
        descriptor.enumerable &&
        descriptor.writable
      ) {
        newObject[key] = descriptor.value;
        continue;
      }
    }

    Object.defineProperty(newObject, key, descriptor);
  }

  return newObject;
}

function copyArray<T>(
  array: Array<T>,
  keepPrototype: boolean,
  cycles: WeakMap<any, any>,
): T {
  const newArray = keepPrototype
    ? new (Object.getPrototypeOf(array).constructor)(array.length)
    : [];
  const length = array.length;

  cycles.set(array, newArray);

  for (let i = 0; i < length; i++) {
    newArray[i] = copyValue(array[i], keepPrototype, EMPTY, cycles);
  }

  return newArray;
}
