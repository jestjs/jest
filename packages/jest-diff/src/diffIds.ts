/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import diff from '@jest/diff-sequences';

const NO_IDS: Uint32Array = new Uint32Array(0);
const sequences = {a: NO_IDS, b: NO_IDS};

// One function for all diffs, instead of a closure for each: V8 can stop
// inlining the calls if the function changes, which doubles the time to diff.
const isCommon = (aIndex: number, bIndex: number): boolean =>
  sequences.a[aIndex] === sequences.b[bIndex];

export const diffIds = (
  a: Uint32Array,
  b: Uint32Array,
  foundSubsequence: (nCommon: number, aCommon: number, bCommon: number) => void,
): void => {
  sequences.a = a;
  sequences.b = b;
  diff(a.length, b.length, isCommon, foundSubsequence);
  sequences.a = NO_IDS;
  sequences.b = NO_IDS;
};
