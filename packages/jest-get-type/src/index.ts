/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

type ValueType =
  | 'array'
  | 'bigint'
  | 'boolean'
  | 'function'
  | 'null'
  | 'number'
  | 'object'
  | 'regexp'
  | 'map'
  | 'set'
  | 'date'
  | 'string'
  | 'symbol'
  | 'undefined';

// get the type of a value with handling the edge cases like `typeof []`
// and `typeof null`
export function getType(value: unknown): ValueType {
  if (value === undefined) {
    return 'undefined';
  }
  if (value === null) {
    return 'null';
  }
  if (Array.isArray(value)) {
    return 'array';
  }
  if (typeof value === 'boolean') {
    return 'boolean';
  }
  if (typeof value === 'function') {
    return 'function';
  }
  if (typeof value === 'number') {
    return 'number';
  }
  if (typeof value === 'string') {
    return 'string';
  }
  if (typeof value === 'bigint') {
    return 'bigint';
  }
  if (typeof value === 'object') {
    // The tag is the same for subclasses and for values from another realm.
    switch (Object.prototype.toString.call(value)) {
      case '[object RegExp]':
        return 'regexp';
      case '[object Map]':
        return 'map';
      case '[object Set]':
        return 'set';
      case '[object Date]':
        return 'date';
      default:
        return 'object';
    }
  }
  if (typeof value === 'symbol') {
    return 'symbol';
  }

  throw new Error(`value of unknown type: ${value}`);
}

export const isPrimitive = (
  value: unknown,
): value is null | undefined | string | number | boolean | symbol | bigint =>
  Object(value) !== value;
