/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 */

import type * as MatcherUtils from 'jest-matcher-utils';

// Format substring but do not enclose in double quote marks.
// The replacement is compatible with pretty-format package.
const printSubstring = (val: string): string => val.replaceAll(/"|\\/g, '\\$&');

export const printReceivedStringContainExpectedSubstring = (
  utils: typeof MatcherUtils,
  received: string,
  start: number,
  length: number, // not end
): string =>
  utils.RECEIVED_COLOR(
    `"${printSubstring(received.slice(0, start))}${utils.INVERTED_COLOR(
      printSubstring(received.slice(start, start + length)),
    )}${printSubstring(received.slice(start + length))}"`,
  );

export const printReceivedStringContainExpectedResult = (
  utils: typeof MatcherUtils,
  received: string,
  result: RegExpExecArray | null,
): string =>
  result === null
    ? utils.printReceived(received)
    : printReceivedStringContainExpectedSubstring(
        utils,
        received,
        result.index,
        result[0].length,
      );

// The serialized array is compatible with pretty-format package min option.
// However, items have default stringify depth (instead of depth - 1)
// so expected item looks consistent by itself and enclosed in the array.
export const printReceivedArrayContainExpectedItem = (
  utils: typeof MatcherUtils,
  received: Array<unknown>,
  index: number,
): string =>
  utils.RECEIVED_COLOR(
    `[${received
      .map((item, i) => {
        const stringified = utils.stringify(item);
        return i === index ? utils.INVERTED_COLOR(stringified) : stringified;
      })
      .join(', ')}]`,
  );

export const printCloseTo = (
  utils: typeof MatcherUtils,
  receivedDiff: number,
  expectedDiff: number,
  precision: number,
  isNot: boolean | undefined,
): string => {
  const receivedDiffString = utils.stringify(receivedDiff);
  const expectedDiffString = receivedDiffString.includes('e')
    ? // toExponential arg is number of digits after the decimal point.
      expectedDiff.toExponential(0)
    : 0 <= precision && precision < 20
      ? // toFixed arg is number of digits after the decimal point.
        // It may be a value between 0 and 20 inclusive.
        // Implementations may optionally support a larger range of values.
        expectedDiff.toFixed(precision + 1)
      : utils.stringify(expectedDiff);

  return (
    `Expected precision:  ${isNot ? ' '.repeat(4) : ''}  ${utils.stringify(precision)}\n` +
    `Expected difference: ${isNot ? 'not ' : ''}< ${utils.EXPECTED_COLOR(
      expectedDiffString,
    )}\n` +
    `Received difference: ${isNot ? ' '.repeat(4) : ''}  ${utils.RECEIVED_COLOR(
      receivedDiffString,
    )}`
  );
};

export const printExpectedConstructorName = (
  utils: typeof MatcherUtils,
  label: string,
  expected: Function,
): string => `${printConstructorName(utils, label, expected, false, true)}\n`;

export const printExpectedConstructorNameNot = (
  utils: typeof MatcherUtils,
  label: string,
  expected: Function,
): string => `${printConstructorName(utils, label, expected, true, true)}\n`;

export const printReceivedConstructorName = (
  utils: typeof MatcherUtils,
  label: string,
  received: Function,
): string => `${printConstructorName(utils, label, received, false, false)}\n`;

// Do not call function if received is equal to expected.
export const printReceivedConstructorNameNot = (
  utils: typeof MatcherUtils,
  label: string,
  received: Function,
  expected: Function,
): string =>
  typeof expected.name === 'string' &&
  expected.name.length > 0 &&
  typeof received.name === 'string' &&
  received.name.length > 0
    ? `${printConstructorName(utils, label, received, true, false)} ${
        Object.getPrototypeOf(received) === expected
          ? 'extends'
          : 'extends … extends'
      } ${utils.EXPECTED_COLOR(expected.name)}\n`
    : `${printConstructorName(utils, label, received, false, false)}\n`;

const printConstructorName = (
  utils: typeof MatcherUtils,
  label: string,
  constructor: Function,
  isNot: boolean,
  isExpected: boolean,
): string =>
  typeof constructor.name === 'string'
    ? constructor.name.length === 0
      ? `${label} name is an empty string`
      : `${label}: ${isNot ? (isExpected ? 'not ' : ' '.repeat(4)) : ''}${
          isExpected
            ? utils.EXPECTED_COLOR(constructor.name)
            : utils.RECEIVED_COLOR(constructor.name)
        }`
    : `${label} name is not a string`;
