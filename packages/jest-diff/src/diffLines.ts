/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {DIFF_DELETE, DIFF_EQUAL, DIFF_INSERT, Diff} from './cleanupSemantic';
import {diffIds} from './diffIds';
import {escapeControlCharacters} from './escapeControlCharacters';
import {
  joinAlignedDiffsExpand,
  joinAlignedDiffsNoExpand,
} from './joinAlignedDiffs';
import {normalizeDiffOptions} from './normalizeDiffOptions';
import type {DiffOptions, DiffOptionsNormalized} from './types';

const isEmptyString = (lines: Array<string>) =>
  lines.length === 1 && lines[0].length === 0;

type ChangeCounts = {
  a: number;
  b: number;
};

const countChanges = (diffs: Array<Diff>): ChangeCounts => {
  let a = 0;
  let b = 0;

  for (const diff of diffs) {
    switch (diff[0]) {
      case DIFF_DELETE:
        a += 1;
        break;

      case DIFF_INSERT:
        b += 1;
        break;
    }
  }

  return {a, b};
};

const printAnnotation = (
  {
    aAnnotation,
    aColor,
    aIndicator,
    bAnnotation,
    bColor,
    bIndicator,
    includeChangeCounts,
    omitAnnotationLines,
  }: DiffOptionsNormalized,
  changeCounts: ChangeCounts,
): string => {
  if (omitAnnotationLines) {
    return '';
  }

  let aRest = '';
  let bRest = '';

  if (includeChangeCounts) {
    const aCount = String(changeCounts.a);
    const bCount = String(changeCounts.b);

    // Padding right aligns the ends of the annotations.
    const baAnnotationLengthDiff = bAnnotation.length - aAnnotation.length;
    const aAnnotationPadding = ' '.repeat(Math.max(0, baAnnotationLengthDiff));
    const bAnnotationPadding = ' '.repeat(Math.max(0, -baAnnotationLengthDiff));

    // Padding left aligns the ends of the counts.
    const baCountLengthDiff = bCount.length - aCount.length;
    const aCountPadding = ' '.repeat(Math.max(0, baCountLengthDiff));
    const bCountPadding = ' '.repeat(Math.max(0, -baCountLengthDiff));

    aRest = `${aAnnotationPadding}  ${aIndicator} ${aCountPadding}${aCount}`;
    bRest = `${bAnnotationPadding}  ${bIndicator} ${bCountPadding}${bCount}`;
  }

  const a = `${aIndicator} ${aAnnotation}${aRest}`;
  const b = `${bIndicator} ${bAnnotation}${bRest}`;
  return `${aColor(a)}\n${bColor(b)}\n\n`;
};

// Format an array of line diffs as comparison lines.
export const printDiffLines = (
  diffs: Array<Diff>,
  options?: DiffOptions,
): string => {
  const optionsNormalized = normalizeDiffOptions(options);
  return (
    printAnnotation(optionsNormalized, countChanges(diffs)) +
    (optionsNormalized.expand
      ? joinAlignedDiffsExpand(diffs, optionsNormalized)
      : joinAlignedDiffsNoExpand(diffs, optionsNormalized))
  );
};

// Compare two arrays of strings line-by-line. Format as comparison lines.
export const diffLinesUnified = (
  aLines: Array<string>,
  bLines: Array<string>,
  options?: DiffOptions,
): string =>
  printDiffLines(
    diffLinesRaw(
      isEmptyString(aLines) ? [] : aLines.map(escapeControlCharacters),
      isEmptyString(bLines) ? [] : bLines.map(escapeControlCharacters),
    ),
    options,
  );

// Given two pairs of arrays of strings:
// Compare the pair of comparison arrays line-by-line.
// Format the corresponding lines in the pair of displayable arrays.
export const diffLinesUnified2 = (
  aLinesDisplay: Array<string>,
  bLinesDisplay: Array<string>,
  aLinesCompare: Array<string>,
  bLinesCompare: Array<string>,
  options?: DiffOptions,
): string => {
  if (isEmptyString(aLinesDisplay) && isEmptyString(aLinesCompare)) {
    aLinesDisplay = [];
    aLinesCompare = [];
  }
  if (isEmptyString(bLinesDisplay) && isEmptyString(bLinesCompare)) {
    bLinesDisplay = [];
    bLinesCompare = [];
  }

  if (
    aLinesDisplay.length !== aLinesCompare.length ||
    bLinesDisplay.length !== bLinesCompare.length
  ) {
    // Fall back to diff of display lines.
    return diffLinesUnified(aLinesDisplay, bLinesDisplay, options);
  }

  const diffs = diffLinesRaw(aLinesCompare, bLinesCompare);

  // Replace comparison lines with displayable lines.
  let aIndex = 0;
  let bIndex = 0;
  for (const diff of diffs) {
    switch (diff[0]) {
      case DIFF_DELETE:
        diff[1] = aLinesDisplay[aIndex];
        aIndex += 1;
        break;

      case DIFF_INSERT:
        diff[1] = bLinesDisplay[bIndex];
        bIndex += 1;
        break;

      default:
        diff[1] = bLinesDisplay[bIndex];
        aIndex += 1;
        bIndex += 1;
    }
  }

  return printDiffLines(diffs, options);
};

// Equal lines have the same id.
const getLineIds = (
  lines: Array<string>,
  lineIds: Map<string, number>,
): Uint32Array => {
  const ids = new Uint32Array(lines.length);
  let index = 0;
  for (const line of lines) {
    let id = lineIds.get(line);
    if (id === undefined) {
      id = lineIds.size;
      lineIds.set(line, id);
    }
    ids[index] = id;
    index += 1;
  }
  return ids;
};

// Return the indexes of the ids that also occur in the other sequence.
const getSharedIndexes = (
  ids: Uint32Array,
  otherIds: Uint32Array,
  idCount: number,
): Array<number> => {
  const isInOther = new Uint8Array(idCount);
  for (const id of otherIds) {
    isInOther[id] = 1;
  }

  const indexes: Array<number> = [];
  let index = 0;
  for (const id of ids) {
    if (isInOther[id] === 1) {
      indexes.push(index);
    }
    index += 1;
  }
  return indexes;
};

// Compare two arrays of strings line-by-line.
export const diffLinesRaw = (
  aLines: Array<string>,
  bLines: Array<string>,
): Array<Diff> => {
  const aLength = aLines.length;
  const bLength = bLines.length;

  const diffs: Array<Diff> = [];
  let aIndex = 0;
  let bIndex = 0;

  const foundSubsequence = (
    nCommon: number,
    aCommon: number,
    bCommon: number,
  ) => {
    for (; aIndex !== aCommon; aIndex += 1) {
      diffs.push(new Diff(DIFF_DELETE, aLines[aIndex]));
    }
    for (; bIndex !== bCommon; bIndex += 1) {
      diffs.push(new Diff(DIFF_INSERT, bLines[bIndex]));
    }
    for (; nCommon !== 0; nCommon -= 1, aIndex += 1, bIndex += 1) {
      diffs.push(new Diff(DIFF_EQUAL, bLines[bIndex]));
    }
  };

  let start = 0;
  let aEnd = aLength;
  let bEnd = bLength;
  while (start < aEnd && start < bEnd && aLines[start] === bLines[start]) {
    start += 1;
  }
  while (
    start < aEnd &&
    start < bEnd &&
    aLines[aEnd - 1] === bLines[bEnd - 1]
  ) {
    aEnd -= 1;
    bEnd -= 1;
  }

  const lineIds = new Map<string, number>();
  const aIds = getLineIds(aLines.slice(start, aEnd), lineIds);
  const bIds = getLineIds(bLines.slice(start, bEnd), lineIds);
  const aShared = getSharedIndexes(aIds, bIds, lineIds.size);
  const bShared = getSharedIndexes(bIds, aIds, lineIds.size);

  const foundMiddleSubsequence = (
    nCommon: number,
    aCommon: number,
    bCommon: number,
  ) => {
    foundSubsequence(nCommon, start + aCommon, start + bCommon);
  };

  foundSubsequence(start, 0, 0);
  if (
    aShared.length === bShared.length &&
    aShared.every((sharedIndex, i) => aIds[sharedIndex] === bIds[bShared[i]])
  ) {
    // All shared lines are in the same order, so they are the only longest
    // common subsequence. `diffIds` finds the same one, but in quadratic time.
    for (const [i, sharedIndex] of aShared.entries()) {
      foundMiddleSubsequence(1, sharedIndex, bShared[i]);
    }
  } else {
    diffIds(aIds, bIds, foundMiddleSubsequence);
  }
  foundSubsequence(aLength - aEnd, aEnd, bEnd);

  return diffs;
};
