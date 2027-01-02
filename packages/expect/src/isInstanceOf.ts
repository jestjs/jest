/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {isPrimitive} from '@jest/get-type';

const ordinaryHasInstance = Function.prototype[Symbol.hasInstance];

/**
 * `instanceof`, but a function without a prototype also throws for a primitive.
 * The operator itself only throws for an object.
 */
export default function isInstanceOf(
  value: unknown,
  expected: Function,
): boolean {
  const isInstance = value instanceof expected;

  if (
    isPrimitive(value) &&
    isPrimitive(expected.prototype) &&
    expected[Symbol.hasInstance] === ordinaryHasInstance
  ) {
    // Passes for a bound class, which has no prototype either.
    ordinaryHasInstance.call(expected, {});
  }

  return isInstance;
}
