/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

export const isPlainObject = (
  value: unknown,
): value is Record<string, unknown> => {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  // An object of another realm has a different `Object.prototype`.
  const prototype = Object.getPrototypeOf(value);
  return prototype === null || Object.getPrototypeOf(prototype) === null;
};

/**
 * Copies nested arrays and plain objects. Every other value, such as a class
 * instance, is the same in the copy.
 */
export default function copyPlainValues<T>(
  value: T,
  copies = new Map<unknown, unknown>(),
): T {
  if (copies.has(value)) {
    return copies.get(value) as T;
  }

  if (Array.isArray(value)) {
    const copy = [...value];
    copies.set(value, copy);
    for (const [index, item] of copy.entries()) {
      copy[index] = copyPlainValues(item, copies);
    }
    return copy as T;
  }

  if (isPlainObject(value)) {
    const copy: Record<string, unknown> = {...value};
    copies.set(value, copy);
    for (const key of Object.keys(copy)) {
      copy[key] = copyPlainValues(copy[key], copies);
    }
    return copy as T;
  }

  return value;
}
