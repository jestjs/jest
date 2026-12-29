/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Copies Istanbul coverage. It can be large and is plain data, which this copies
 * much faster than `structuredClone`.
 *
 * It doesn't call methods of `value`, because those belong to the test
 * environment. A test can change them, and `map` would create its array there.
 */
export function copyCoverage<T>(value: T): T {
  if (typeof value !== 'object' || value === null) {
    return value;
  }
  if (Array.isArray(value)) {
    // `for...of` would call the iterator of the test environment's array, and
    // `Array.from` is several times slower.
    const items: Array<unknown> = [];
    // eslint-disable-next-line unicorn/no-for-loop, @typescript-eslint/prefer-for-of
    for (let index = 0; index < value.length; index++) {
      items.push(copyCoverage(value[index]));
    }
    return items as T;
  }
  const copy: Record<string, unknown> = {};
  for (const key in value) {
    if (Object.hasOwn(value, key)) {
      copy[key] = copyCoverage(value[key]);
    }
  }
  return copy as T;
}
