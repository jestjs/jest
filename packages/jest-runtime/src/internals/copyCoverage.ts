/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Copies Istanbul coverage. It can be large and is plain data, which this copies
 * much faster than `structuredClone`.
 */
export function copyCoverage<T>(value: T): T {
  if (typeof value !== 'object' || value === null) {
    return value;
  }
  if (Array.isArray(value)) {
    // `value.map` would create the array in the test environment.
    return Array.from(value, item => copyCoverage(item)) as T;
  }
  const copy: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    copy[key] = copyCoverage(item);
  }
  return copy as T;
}
