/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {fc, it} from '@fast-check/jest';
import diffSequences from '@jest/diff-sequences';
import {
  DIFF_DELETE,
  DIFF_EQUAL,
  DIFF_INSERT,
  type Diff,
  diffLinesRaw,
  diffStringsRaw,
} from '../';

const textsWithout = (diffs: Array<Diff>, op: number) =>
  diffs.filter(diff => diff[0] !== op).map(diff => diff[1]);

const lines = (...choices: Array<string>) =>
  fc.array(fc.constantFrom(...choices), {maxLength: 30});

const getReferenceDiffs = (a: Array<string>, b: Array<string>) => {
  const diffs: Array<[number, string]> = [];
  let aIndex = 0;
  let bIndex = 0;
  const foundSubsequence = (
    nCommon: number,
    aCommon: number,
    bCommon: number,
  ) => {
    for (const line of a.slice(aIndex, aCommon))
      diffs.push([DIFF_DELETE, line]);
    for (const line of b.slice(bIndex, bCommon))
      diffs.push([DIFF_INSERT, line]);
    aIndex = aCommon + nCommon;
    bIndex = bCommon + nCommon;
    for (const line of b.slice(bCommon, bIndex)) diffs.push([DIFF_EQUAL, line]);
  };
  diffSequences(
    a.length,
    b.length,
    (aIndex, bIndex) => a[aIndex] === b[bIndex],
    foundSubsequence,
  );
  foundSubsequence(0, a.length, b.length);
  return diffs;
};

// Includes unpaired surrogates, and characters with the same low byte.
const text = () =>
  fc.string({
    maxLength: 40,
    unit: fc.constantFrom('a', '\u0161', ' ', '\n', '\uD83D', '\uDE00'),
  });

describe('diffLinesRaw', () => {
  it.prop([lines('a', 'b', 'c'), lines('b', 'c', 'd')])(
    'keeps every line of both inputs in order',
    (a, b) => {
      const diffs = diffLinesRaw(a, b);
      expect(textsWithout(diffs, DIFF_INSERT)).toEqual(a);
      expect(textsWithout(diffs, DIFF_DELETE)).toEqual(b);
    },
  );

  it.prop([lines('a', 'b', 'c'), lines('b', 'c', 'd')], {numRuns: 2000})(
    'finds the same common lines as `diff-sequences`',
    (a, b) => {
      expect(diffLinesRaw(a, b).map(diff => [diff[0], diff[1]])).toEqual(
        getReferenceDiffs(a, b),
      );
    },
  );

  it.prop([
    fc.array(fc.constantFrom('keep', 'delete', 'insert', 'replace'), {
      maxLength: 30,
    }),
  ])('keeps every line that both inputs have in the same order', changes => {
    const expected = changes.flatMap((change, index) => {
      switch (change) {
        case 'delete':
          return [[DIFF_DELETE, `a${index}`]];
        case 'insert':
          return [[DIFF_INSERT, `b${index}`]];
        case 'replace':
          return [
            [DIFF_DELETE, `a${index}`],
            [DIFF_INSERT, `b${index}`],
          ];
        default:
          return [[DIFF_EQUAL, `${index}`]];
      }
    });
    const linesWithout = (op: number) =>
      expected.filter(diff => diff[0] !== op).map(diff => String(diff[1]));

    const diffs = diffLinesRaw(
      linesWithout(DIFF_INSERT),
      linesWithout(DIFF_DELETE),
    );
    const common = diffs.filter(diff => diff[0] === DIFF_EQUAL);
    expect(common.map(diff => diff[1])).toEqual(
      expected.filter(diff => diff[0] === DIFF_EQUAL).map(diff => diff[1]),
    );
    expect(textsWithout(diffs, DIFF_INSERT)).toEqual(linesWithout(DIFF_INSERT));
    expect(textsWithout(diffs, DIFF_DELETE)).toEqual(linesWithout(DIFF_DELETE));
  });

  it.prop([lines('s', 't'), lines('a', 'b'), lines('c', 'd'), lines('s', 't')])(
    'deletes and then inserts a middle that has no common lines',
    (start, aMiddle, bMiddle, end) => {
      const diffs = diffLinesRaw(
        [...start, ...aMiddle, ...end],
        [...start, ...bMiddle, ...end],
      );
      expect(diffs.map(diff => [diff[0], diff[1]])).toEqual([
        ...start.map(line => [DIFF_EQUAL, line]),
        ...aMiddle.map(line => [DIFF_DELETE, line]),
        ...bMiddle.map(line => [DIFF_INSERT, line]),
        ...end.map(line => [DIFF_EQUAL, line]),
      ]);
    },
  );
});

describe('diffStringsRaw', () => {
  it.prop([text(), text(), fc.boolean()])(
    'keeps every character of both inputs in order',
    (a, b, cleanup) => {
      const diffs = diffStringsRaw(a, b, cleanup);
      expect(textsWithout(diffs, DIFF_INSERT).join('')).toBe(a);
      expect(textsWithout(diffs, DIFF_DELETE).join('')).toBe(b);
    },
  );
});
