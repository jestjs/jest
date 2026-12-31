/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

const MAX_ARRAY_LENGTH = 2 ** 32 - 1;

const isIndex = (key: string) =>
  /^(?:0|[1-9]\d*)$/.test(key) && Number(key) < MAX_ARRAY_LENGTH;

/** Own enumerable keys of an array that are not indexes. */
export default function getArrayPropertyKeys(
  array: Array<unknown>,
): Array<string | symbol> {
  return [
    ...Object.keys(array)
      .filter(key => !isIndex(key))
      .sort(),
    ...Object.getOwnPropertySymbols(array).filter(
      symbol => Object.getOwnPropertyDescriptor(array, symbol)?.enumerable,
    ),
  ];
}
