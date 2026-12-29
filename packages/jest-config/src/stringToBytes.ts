/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

function toWholeBytes(bytes: number): number {
  const wholeBytes = Math.floor(bytes);
  // `jest-worker` reads limits up to 1 as a share of the memory.
  if (bytes !== 0 && wholeBytes < 2) {
    throw new Error('Unexpected numerical input');
  }
  return wholeBytes;
}

function stringToBytes(
  input: undefined,
  percentageReference?: number,
): undefined;
function stringToBytes(input: null, percentageReference?: number): null;
function stringToBytes(
  input: string | number,
  percentageReference?: number,
): number;

/**
 * Converts a string representing an amount of memory to bytes.
 *
 * @param input The value to convert to bytes.
 * @param percentageReference The reference value to use when a '%' value is supplied.
 */
function stringToBytes(
  input: string | number | null | undefined,
  percentageReference?: number,
): number | null | undefined {
  if (input === null || input === undefined) {
    return input;
  }

  if (typeof input === 'string') {
    if (Number.isNaN(Number.parseFloat(input.slice(-1)))) {
      // eslint-disable-next-line prefer-const
      let [, numericString, trailingChars] =
        // eslint-disable-next-line regexp/no-super-linear-backtracking, regexp/no-super-linear-move -- config values are short
        input.match(/(.*?)([^\d.-]+)$/) || [];

      if (trailingChars && numericString) {
        const numericValue = Number(numericString);
        trailingChars = trailingChars.toLowerCase();

        if (
          !(numericValue >= 0) ||
          (trailingChars === '%' && numericValue > 100)
        ) {
          throw new Error('Unexpected input');
        }

        switch (trailingChars) {
          case '%':
            input = numericValue / 100;
            break;
          case 'kb':
          case 'k':
            return toWholeBytes(numericValue * 1000);
          case 'kib':
            return toWholeBytes(numericValue * 1024);
          case 'mb':
          case 'm':
            return toWholeBytes(numericValue * 1000 * 1000);
          case 'mib':
            return toWholeBytes(numericValue * 1024 * 1024);
          case 'gb':
          case 'g':
            return toWholeBytes(numericValue * 1000 * 1000 * 1000);
          case 'gib':
            return toWholeBytes(numericValue * 1024 * 1024 * 1024);
        }
      }

      // It ends in some kind of char so we need to do some parsing
    } else {
      input = Number(input);
    }
  }

  if (typeof input === 'number') {
    if (input === 0) {
      return 0;
    }
    if (input <= 1 && input > 0) {
      if (percentageReference) {
        return toWholeBytes(input * percentageReference);
      }
      throw new Error(
        'For a percentage based memory limit a percentageReference must be supplied',
      );
    }
    if (Number.isSafeInteger(Math.floor(input))) {
      return toWholeBytes(input);
    }
    throw new Error('Unexpected numerical input');
  }

  throw new Error('Unexpected input');
}

// https://github.com/import-js/eslint-plugin-import/issues/1590
export default stringToBytes;
