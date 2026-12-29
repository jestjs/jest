/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 */

import * as fc from 'fast-check';
import diff from '../';

fc.configureGlobal({seed: jest.getSeed()});

const char = () =>
  fc.string({maxLength: 1, minLength: 1, unit: 'grapheme-ascii'});

const findCommonItems = (a: Array<string>, b: Array<string>): Array<string> => {
  const array: Array<string> = [];
  diff(
    a.length,
    b.length,
    (aIndex: number, bIndex: number) => a[aIndex] === b[bIndex],
    (nCommon: number, aCommon: number) => {
      for (; nCommon !== 0; nCommon -= 1, aCommon += 1) {
        array.push(a[aCommon]);
      }
    },
  );
  return array;
};

const extractCount = (data: Array<string>): Map<string, number> => {
  const countPerChar = new Map<string, number>();
  for (const item of data) {
    const currentCount = countPerChar.get(item) ?? 0;
    countPerChar.set(item, currentCount + 1);
  }
  return countPerChar;
};

const flatten = (data: Array<Array<string>>) => {
  const array: Array<string> = [];
  for (const items of data) {
    array.push(...items);
  }
  return array;
};

const isSubsequenceOf = (
  subsequence: Array<string>,
  sequence: Array<string>,
): boolean => {
  let iSub = 0;
  for (let iSeq = 0; iSeq !== sequence.length; iSeq += 1) {
    if (iSub !== subsequence.length && subsequence[iSub] === sequence[iSeq]) {
      iSub += 1;
    }
  }

  return iSub === subsequence.length;
};

it('should be reflexive', () => {
  fc.assert(
    fc.property(fc.array(char()), a => {
      expect(findCommonItems(a, a)).toEqual(a);
    }),
  );
});

it('should find the same number of common items when switching the inputs', () => {
  fc.assert(
    fc.property(
      fc.array(char()),
      fc.array(char()),
      // findCommonItems is not symmetric as:
      // > findCommonItems(["Z"," "], [" ","Z"]) = [" "]
      // > findCommonItems([" ","Z"], ["Z"," "]) = ["Z"]
      (a, b) => {
        const commonItems = findCommonItems(a, b);
        const symmetricCommonItems = findCommonItems(b, a);
        expect(symmetricCommonItems).toHaveLength(commonItems.length);
      },
    ),
  );
});

it('should have at most the length of its inputs', () => {
  fc.assert(
    fc.property(fc.array(char()), fc.array(char()), (a, b) => {
      const commonItems = findCommonItems(a, b);
      expect(commonItems.length).toBeLessThanOrEqual(a.length);
      expect(commonItems.length).toBeLessThanOrEqual(b.length);
    }),
  );
});

it('should have at most the same number of each character as its inputs', () => {
  fc.assert(
    fc.property(fc.array(char()), fc.array(char()), (a, b) => {
      const commonItems = findCommonItems(a, b);
      const commonCount = extractCount(commonItems);
      const aCount = extractCount(a);
      for (const [item, count] of commonCount) {
        const countOfItemInA = aCount.get(item) ?? 0;
        expect(countOfItemInA).toBeGreaterThanOrEqual(count);
      }
    }),
  );
});

it('should be a subsequence of its inputs', () => {
  fc.assert(
    fc.property(fc.array(char()), fc.array(char()), (a, b) => {
      const commonItems = findCommonItems(a, b);
      expect(isSubsequenceOf(commonItems, a)).toBe(true);
      expect(isSubsequenceOf(commonItems, b)).toBe(true);
    }),
  );
});

it('should be no-op when passing common items', () => {
  fc.assert(
    fc.property(fc.array(char()), fc.array(char()), (a, b) => {
      const commonItems = findCommonItems(a, b);
      expect(findCommonItems(a, commonItems)).toEqual(commonItems);
      expect(findCommonItems(commonItems, a)).toEqual(commonItems);
    }),
  );
});

it('should find the exact common items when one array is subarray of the other', () => {
  fc.assert(
    fc.property(fc.array(fc.array(char())), data => {
      const allData = flatten(data); // [...data[0], ...data[1], ...data[2], ...data[3], ...]
      const partialData = flatten(data.filter((_, i) => i % 2 === 1)); // [...data[1], ...data[3], ...]
      const commonItems = findCommonItems(allData, partialData);
      // We have:
      // 1. commonItems contains at least all the items of partialData as they are in allData too
      // 2. commonItems cannot contain more items than its inputs (partialData for instance)
      expect(commonItems.length).toBeGreaterThanOrEqual(partialData.length);
    }),
  );
});

// Few distinct items, so that sequences have many alternative alignments.
const repetitiveItems = (maxLength: number) =>
  fc.array(fc.constantFrom('a', 'b', 'c'), {maxLength});

const longestCommonLength = (a: Array<string>, b: Array<string>): number => {
  let previous = Array.from({length: b.length + 1}, () => 0);
  for (const aItem of a) {
    const current = [0];
    for (const [bIndex, bItem] of b.entries()) {
      current.push(
        aItem === bItem
          ? previous[bIndex] + 1
          : Math.max(previous[bIndex + 1], current[bIndex]),
      );
    }
    previous = current;
  }
  return previous[b.length];
};

it('should find a longest common subsequence', () => {
  fc.assert(
    fc.property(repetitiveItems(40), repetitiveItems(40), (a, b) => {
      expect(findCommonItems(a, b)).toHaveLength(longestCommonLength(a, b));
    }),
  );
});

it('should report ordered common items at the indexes of each input', () => {
  fc.assert(
    fc.property(
      repetitiveItems(60),
      repetitiveItems(15),
      fc.boolean(),
      (long, short, swap) => {
        const [a, b] = swap ? [short, long] : [long, short];
        let aEnd = 0;
        let bEnd = 0;
        diff(
          a.length,
          b.length,
          (aIndex, bIndex) => a[aIndex] === b[bIndex],
          (nCommon, aCommon, bCommon) => {
            expect(nCommon).toBeGreaterThan(0);
            expect(aCommon).toBeGreaterThanOrEqual(aEnd);
            expect(bCommon).toBeGreaterThanOrEqual(bEnd);
            aEnd = aCommon + nCommon;
            bEnd = bCommon + nCommon;
            expect(a.slice(aCommon, aEnd)).toEqual(b.slice(bCommon, bEnd));
          },
        );
        expect(aEnd).toBeLessThanOrEqual(a.length);
        expect(bEnd).toBeLessThanOrEqual(b.length);
      },
    ),
  );
});

it('should compare only indexes that are inside each input', () => {
  fc.assert(
    fc.property(
      repetitiveItems(60),
      repetitiveItems(15),
      fc.boolean(),
      (long, short, swap) => {
        const [a, b] = swap ? [short, long] : [long, short];
        const outside: Array<[number, number]> = [];
        diff(
          a.length,
          b.length,
          (aIndex, bIndex) => {
            if (!(aIndex in a) || !(bIndex in b)) {
              outside.push([aIndex, bIndex]);
            }
            return a[aIndex] === b[bIndex];
          },
          () => {},
        );
        expect(outside).toEqual([]);
      },
    ),
  );
});
