/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import ansiRegex from 'ansi-regex';
import chalk, {type Chalk} from 'chalk';
import {getType, isPrimitive} from '@jest/get-type';
import {
  DIFF_DELETE,
  DIFF_EQUAL,
  DIFF_INSERT,
  type Diff,
  type DiffOptions as ImportDiffOptions,
  diff as diffDefault,
  diffLinesUnified,
  diffStringsRaw,
  diffStringsUnified,
} from 'jest-diff';
import {
  format as prettyFormat,
  plugins as prettyFormatPlugins,
} from 'pretty-format';
import * as ArrayWithProperties from './ArrayWithProperties';
import Replaceable from './Replaceable';
import deepCyclicCopyReplaceable, {
  SERIALIZABLE_PROPERTIES,
  isKeptByReference,
} from './deepCyclicCopyReplaceable';

export {SERIALIZABLE_PROPERTIES};

const {
  AsymmetricMatcher,
  BlobAndFile,
  DOMCollection,
  DOMElement,
  Immutable,
  ReactElement,
  ReactTestComponent,
} = prettyFormatPlugins;

const PLUGINS = [
  ReactTestComponent,
  ReactElement,
  DOMElement,
  DOMCollection,
  Immutable,
  AsymmetricMatcher,
  BlobAndFile,
];

type MatcherHintColor = (arg: string) => string; // subset of Chalk type

export type MatcherHintOptions = {
  comment?: string;
  expectedColor?: MatcherHintColor;
  isDirectExpectCall?: boolean;
  isNot?: boolean;
  promise?: string;
  receivedColor?: MatcherHintColor;
  secondArgument?: string;
  secondArgumentColor?: MatcherHintColor;
};

export type DiffOptions = ImportDiffOptions;

export const EXPECTED_COLOR: Chalk = chalk.green;
export const RECEIVED_COLOR: Chalk = chalk.red;
export const INVERTED_COLOR: Chalk = chalk.inverse;
export const BOLD_WEIGHT: Chalk = chalk.bold;
export const DIM_COLOR: Chalk = chalk.dim;

const MULTILINE_REGEXP = /\n/;
const SPACE_SYMBOL = '\u{00B7}'; // middle dot

const NUMBERS = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
];

export const SUGGEST_TO_CONTAIN_EQUAL = chalk.dim(
  'Looks like you wanted to test for object/array equality with the stricter `toContain` matcher. You probably need to use `toContainEqual` instead.',
);

export const stringify = (
  object: unknown,
  maxDepth = 10,
  maxWidth = 10,
): string => {
  const MAX_LENGTH = 10_000;
  let result;

  try {
    result = prettyFormat(object, {
      maxDepth,
      maxWidth,
      min: true,
      plugins: PLUGINS,
    });
  } catch {
    result = prettyFormat(object, {
      callToJSON: false,
      maxDepth,
      maxWidth,
      min: true,
      plugins: PLUGINS,
    });
  }

  if (result.length >= MAX_LENGTH && maxDepth > 1) {
    return stringify(object, Math.floor(maxDepth / 2), maxWidth);
  }
  if (result.length >= MAX_LENGTH && maxWidth > 1) {
    return stringify(object, maxDepth, Math.floor(maxWidth / 2));
  }
  return result;
};

// The lookbehind keeps matching linear in long runs of inner whitespace.
const TRAILING_WHITESPACE_REGEXP = /(?<!\s)\s+$/gm;

export const highlightTrailingWhitespace = (text: string): string =>
  text.replaceAll(TRAILING_WHITESPACE_REGEXP, chalk.inverse('$&'));

// Instead of inverse highlight which now implies a change,
// replace common spaces with middle dot at the end of any line.
const replaceTrailingSpaces = (text: string): string =>
  text.replaceAll(TRAILING_WHITESPACE_REGEXP, spaces =>
    SPACE_SYMBOL.repeat(spaces.length),
  );

export const printReceived = (object: unknown): string =>
  RECEIVED_COLOR(replaceTrailingSpaces(stringify(object)));
export const printExpected = (value: unknown): string =>
  EXPECTED_COLOR(replaceTrailingSpaces(stringify(value)));

export function printWithType<T>(
  name: string,
  value: T,
  print: (value: T) => string,
): string {
  const type = getType(value);
  const hasType =
    type === 'null' || type === 'undefined'
      ? ''
      : `${name} has type:  ${type}\n`;
  const hasValue = `${name} has value: ${print(value)}`;
  return hasType + hasValue;
}

export const ensureNoExpected = (
  expected: unknown,
  matcherName: string,
  options?: MatcherHintOptions,
): void => {
  if (expected === undefined) {
    return;
  }

  // Prepend maybe not only for backward compatibility.
  const matcherString = (options ? '' : '[.not]') + matcherName;
  throw new Error(
    matcherErrorMessage(
      matcherHint(matcherString, undefined, '', options),
      // Because expected is omitted in hint above,
      // expected is black instead of green in message below.
      'this matcher must not have an expected argument',
      printWithType('Expected', expected, printExpected),
    ),
  );
};

/**
 * Ensures that `actual` is of type `number | bigint`
 */
export const ensureActualIsNumber = (
  actual: unknown,
  matcherName: string,
  options?: MatcherHintOptions,
): void => {
  if (typeof actual === 'number' || typeof actual === 'bigint') {
    return;
  }

  // Prepend maybe not only for backward compatibility.
  const matcherString = (options ? '' : '[.not]') + matcherName;
  throw new Error(
    matcherErrorMessage(
      matcherHint(matcherString, undefined, undefined, options),
      `${RECEIVED_COLOR('received')} value must be a number or bigint`,
      printWithType('Received', actual, printReceived),
    ),
  );
};

/**
 * Ensures that `expected` is of type `number | bigint`
 */
export const ensureExpectedIsNumber = (
  expected: unknown,
  matcherName: string,
  options?: MatcherHintOptions,
): void => {
  if (typeof expected === 'number' || typeof expected === 'bigint') {
    return;
  }

  // Prepend maybe not only for backward compatibility.
  const matcherString = (options ? '' : '[.not]') + matcherName;
  throw new Error(
    matcherErrorMessage(
      matcherHint(matcherString, undefined, undefined, options),
      `${EXPECTED_COLOR('expected')} value must be a number or bigint`,
      printWithType('Expected', expected, printExpected),
    ),
  );
};

/**
 * Ensures that `actual` & `expected` are of type `number | bigint`
 */
export const ensureNumbers = (
  actual: unknown,
  expected: unknown,
  matcherName: string,
  options?: MatcherHintOptions,
): void => {
  ensureActualIsNumber(actual, matcherName, options);
  ensureExpectedIsNumber(expected, matcherName, options);
};

export const ensureExpectedIsNonNegativeInteger = (
  expected: unknown,
  matcherName: string,
  options?: MatcherHintOptions,
): void => {
  if (
    typeof expected === 'number' &&
    Number.isSafeInteger(expected) &&
    expected >= 0
  ) {
    return;
  }

  // Prepend maybe not only for backward compatibility.
  const matcherString = (options ? '' : '[.not]') + matcherName;
  throw new Error(
    matcherErrorMessage(
      matcherHint(matcherString, undefined, undefined, options),
      `${EXPECTED_COLOR('expected')} value must be a non-negative integer`,
      printWithType('Expected', expected, printExpected),
    ),
  );
};

// Given array of diffs, return concatenated string:
// * include common substrings
// * exclude change substrings which have opposite op
// * include change substrings which have argument op
//   with inverse highlight only if there is a common substring
const getCommonAndChangedSubstrings = (
  diffs: Array<Diff>,
  op: number,
  hasCommonDiff: boolean,
): string =>
  diffs.reduce(
    (reduced: string, diff: Diff): string =>
      reduced +
      (diff[0] === DIFF_EQUAL
        ? diff[1]
        : diff[0] === op
          ? hasCommonDiff
            ? INVERTED_COLOR(diff[1])
            : diff[1]
          : ''),
    '',
  );

const isLineDiffable = (expected: unknown, received: unknown): boolean => {
  const expectedType = getType(expected);
  const receivedType = getType(received);

  if (expectedType !== receivedType) {
    return false;
  }

  if (isPrimitive(expected)) {
    // Print generic line diff for strings only:
    // * if neither string is empty
    // * if either string has more than one line
    return (
      typeof expected === 'string' &&
      typeof received === 'string' &&
      expected.length > 0 &&
      received.length > 0 &&
      (MULTILINE_REGEXP.test(expected) || MULTILINE_REGEXP.test(received))
    );
  }

  if (['date', 'function', 'regexp'].includes(expectedType)) {
    return false;
  }

  if (expected instanceof Error && received instanceof Error) {
    return false;
  }

  if (
    receivedType === 'object' &&
    typeof (received as any).asymmetricMatch === 'function'
  ) {
    return false;
  }

  return true;
};

const MAX_DIFF_STRING_LENGTH = 20_000;

const formatWithArrayProperties = (value: unknown): string =>
  prettyFormat(value, {
    callToJSON: false,
    maxDepth: 10,
    plugins: [ArrayWithProperties, ...PLUGINS],
  });

export const printDiffOrStringify = (
  expected: unknown,
  received: unknown,
  expectedLabel: string,
  receivedLabel: string,
  expand: boolean, // CLI options: true if `--expand` or false if `--no-expand`
): string => {
  if (
    typeof expected === 'string' &&
    typeof received === 'string' &&
    expected !== received &&
    expected.length > 0 &&
    received.length > 0 &&
    expected.length <= MAX_DIFF_STRING_LENGTH &&
    received.length <= MAX_DIFF_STRING_LENGTH
  ) {
    if (expected.includes('\n') || received.includes('\n')) {
      return diffStringsUnified(expected, received, {
        aAnnotation: expectedLabel,
        bAnnotation: receivedLabel,
        changeLineTrailingSpaceColor: chalk.bgYellow,
        commonLineTrailingSpaceColor: chalk.bgYellow,
        emptyFirstOrLastLinePlaceholder: '↵', // U+21B5
        expand,
        includeChangeCounts: true,
      });
    }

    const diffs = diffStringsRaw(expected, received, true);
    const hasCommonDiff = diffs.some(diff => diff[0] === DIFF_EQUAL);

    const printLabel = getLabelPrinter(expectedLabel, receivedLabel);
    const expectedLine =
      printLabel(expectedLabel) +
      printExpected(
        getCommonAndChangedSubstrings(diffs, DIFF_DELETE, hasCommonDiff),
      );
    const receivedLine =
      printLabel(receivedLabel) +
      printReceived(
        getCommonAndChangedSubstrings(diffs, DIFF_INSERT, hasCommonDiff),
      );

    return `${expectedLine}\n${receivedLine}`;
  }

  if (isLineDiffable(expected, received)) {
    const {replacedExpected, replacedReceived} =
      replaceMatchedToAsymmetricMatcher(expected, received);
    const difference = diffDefault(replacedExpected, replacedReceived, {
      aAnnotation: expectedLabel,
      bAnnotation: receivedLabel,
      expand,
      includeChangeCounts: true,
    });

    if (
      typeof difference === 'string' &&
      difference.includes(`- ${expectedLabel}`) &&
      difference.includes(`+ ${receivedLabel}`)
    ) {
      return difference;
    }

    if (stringify(replacedExpected) === stringify(replacedReceived)) {
      const expectedText = formatWithArrayProperties(replacedExpected);
      const receivedText = formatWithArrayProperties(replacedReceived);

      if (expectedText !== receivedText) {
        return diffLinesUnified(
          expectedText.split('\n'),
          receivedText.split('\n'),
          {
            aAnnotation: expectedLabel,
            bAnnotation: receivedLabel,
            expand,
            includeChangeCounts: true,
          },
        );
      }
    }
  }

  const printLabel = getLabelPrinter(expectedLabel, receivedLabel);
  const expectedLine = printLabel(expectedLabel) + printExpected(expected);
  const receivedLine =
    printLabel(receivedLabel) +
    (stringify(expected) === stringify(received)
      ? 'serializes to the same string'
      : printReceived(received));

  return `${expectedLine}\n${receivedLine}`;
};

// Sometimes, e.g. when comparing two numbers, the output from jest-diff
// does not contain more information than the `Expected:` / `Received:` already gives.
// In those cases, we do not print a diff to make the output shorter and not redundant.
const shouldPrintDiff = (actual: unknown, expected: unknown) => {
  if (typeof actual === 'number' && typeof expected === 'number') {
    return false;
  }
  if (typeof actual === 'bigint' && typeof expected === 'bigint') {
    return false;
  }
  if (typeof actual === 'boolean' && typeof expected === 'boolean') {
    return false;
  }
  return true;
};

// `deepCyclicCopyReplaceable` reads a copy only when it finds the same object again
class CopiesByOriginal extends Map<unknown, unknown> {
  readonly shared = new Set<unknown>();

  override get(original: unknown): unknown {
    const copy = super.get(original);
    this.shared.add(copy);
    return copy;
  }
}

export function replaceMatchedToAsymmetricMatcher(
  replacedExpected: unknown,
  replacedReceived: unknown,
): {replacedExpected: unknown; replacedReceived: unknown} {
  const expectedCopies = new CopiesByOriginal();
  const receivedCopies = new CopiesByOriginal();
  const expectedCopy = deepCyclicCopyReplaceable(
    replacedExpected,
    expectedCopies,
  );
  const receivedCopy = deepCyclicCopyReplaceable(
    replacedReceived,
    receivedCopies,
  );
  const originals = new Map(
    [...expectedCopies, ...receivedCopies].map(([original, copy]) => [
      copy,
      original,
    ]),
  );

  return _replaceMatchedToAsymmetricMatcher(
    expectedCopy,
    receivedCopy,
    [],
    [],
    originals,
    new Set([...expectedCopies.shared, ...receivedCopies.shared]),
  );
}

function getOriginalMatcher(
  matcher: AsymmetricMatcher,
  originals: Map<unknown, unknown>,
): AsymmetricMatcher {
  const original = originals.get(matcher);
  return isAsymmetricMatcher(original) ? original : matcher;
}

// Copies have no private fields, so a matcher that reads one would throw.
function matchOriginals(
  matcher: AsymmetricMatcher,
  value: unknown,
  originals: Map<unknown, unknown>,
): boolean {
  return getOriginalMatcher(matcher, originals).asymmetricMatch(
    originals.get(value) ?? value,
  );
}

function _replaceMatchedToAsymmetricMatcher(
  replacedExpected: unknown,
  replacedReceived: unknown,
  expectedCycles: Array<unknown>,
  receivedCycles: Array<unknown>,
  originals: Map<unknown, unknown>,
  shared: Set<unknown>,
  isInShared = false,
) {
  if (!Replaceable.isReplaceable(replacedExpected, replacedReceived)) {
    return {replacedExpected, replacedReceived};
  }

  // These are the user's own objects, so nothing may be written to them.
  if (
    isKeptByReference(replacedExpected) ||
    isKeptByReference(replacedReceived)
  ) {
    return {replacedExpected, replacedReceived};
  }

  if (
    expectedCycles.includes(replacedExpected) ||
    receivedCycles.includes(replacedReceived)
  ) {
    return {replacedExpected, replacedReceived};
  }

  expectedCycles.push(replacedExpected);
  receivedCycles.push(replacedReceived);

  // A shared object is printed in more than one place, but it can hold only one message
  const canShowMessage =
    !isInShared &&
    !shared.has(replacedExpected) &&
    !shared.has(replacedReceived);

  const expectedReplaceable = new Replaceable(replacedExpected);
  const receivedReplaceable = new Replaceable(replacedReceived);

  expectedReplaceable.forEach((expectedValue: unknown, key: unknown) => {
    const receivedValue = receivedReplaceable.get(key);
    if (isAsymmetricMatcher(expectedValue)) {
      if (matchOriginals(expectedValue, receivedValue, originals)) {
        receivedReplaceable.set(key, expectedValue);
      } else if (canShowMessage && !isAsymmetricMatcher(receivedValue)) {
        expectedReplaceable.set(
          key,
          withMismatchMessage(expectedValue, receivedValue, originals),
        );
      }
    } else if (isAsymmetricMatcher(receivedValue)) {
      if (matchOriginals(receivedValue, expectedValue, originals)) {
        expectedReplaceable.set(key, receivedValue);
      } else if (canShowMessage) {
        receivedReplaceable.set(
          key,
          withMismatchMessage(receivedValue, expectedValue, originals),
        );
      }
    } else if (Replaceable.isReplaceable(expectedValue, receivedValue)) {
      const replaced = _replaceMatchedToAsymmetricMatcher(
        expectedValue,
        receivedValue,
        expectedCycles,
        receivedCycles,
        originals,
        shared,
        !canShowMessage,
      );
      expectedReplaceable.set(key, replaced.replacedExpected);
      receivedReplaceable.set(key, replaced.replacedReceived);
    }
  });

  return {
    replacedExpected: expectedReplaceable.object,
    replacedReceived: receivedReplaceable.object,
  };
}

type AsymmetricMatcher = {
  $$typeof?: symbol;
  asymmetricMatch: Function;
  getMismatchMessage?: (other: unknown) => unknown;
  toAsymmetricMatcher?: () => string;
};

const ANSI_REGEX = ansiRegex();
const ASYMMETRIC_MATCHER = Symbol.for('jest.asymmetricMatcher');
const LINE_BREAK_REGEX = /[\n\r\u2028\u2029]/;
const MAX_MISMATCH_MESSAGE_LENGTH = 120;

const truncateMismatchMessage = (message: string): string =>
  message.length <= MAX_MISMATCH_MESSAGE_LENGTH
    ? message
    : `${message
        .slice(0, MAX_MISMATCH_MESSAGE_LENGTH)
        // The cut can split a surrogate pair
        .replace(/[\uD800-\uDBFF]$/, '')
        .trimEnd()}…`;

// One object for each failed field: a reused matcher has a different message on each field
function withMismatchMessage(
  matcher: AsymmetricMatcher,
  other: unknown,
  originals: Map<unknown, unknown>,
): AsymmetricMatcher {
  // pretty-format prints an object without this type as a plain object, from its own properties
  if (matcher.$$typeof !== ASYMMETRIC_MATCHER) {
    return matcher;
  }

  let message: unknown;
  try {
    message = getOriginalMatcher(matcher, originals).getMismatchMessage?.(
      originals.get(other) ?? other,
    );
  } catch {
    return matcher;
  }
  if (typeof message !== 'string') {
    return matcher;
  }

  const oneLine = message
    .replaceAll(ANSI_REGEX, '')
    .split(LINE_BREAK_REGEX)
    .map(line => line.trim())
    .filter(Boolean)
    .join(' ');
  const name = matcher.toAsymmetricMatcher?.();
  if (oneLine === '' || name === undefined) {
    return matcher;
  }

  const printed = `${name} (${truncateMismatchMessage(oneLine)})`;
  return Object.create(matcher, {
    toAsymmetricMatcher: {value: () => printed},
  });
}

function isAsymmetricMatcher(data: any): data is AsymmetricMatcher {
  const type = getType(data);
  return type === 'object' && typeof data.asymmetricMatch === 'function';
}

export const diff = (
  a: unknown,
  b: unknown,
  options?: DiffOptions,
): string | null => (shouldPrintDiff(a, b) ? diffDefault(a, b, options) : null);

export const pluralize = (word: string, count: number): string =>
  `${NUMBERS[count] || count} ${word}${count === 1 ? '' : 's'}`;

// To display lines of labeled values as two columns with monospace alignment:
// given the strings which will describe the values,
// return function which given each string, returns the label:
// string, colon, space, and enough padding spaces to align the value.

type PrintLabel = (string: string) => string;

export const getLabelPrinter = (...strings: Array<string>): PrintLabel => {
  const maxLength = strings.reduce(
    (max, string) => Math.max(string.length, max),
    0,
  );
  return (string: string): string =>
    `${string}: ${' '.repeat(maxLength - string.length)}`;
};

export const matcherErrorMessage = (
  hint: string, // assertion returned from call to matcherHint
  generic: string, // condition which correct value must fulfill
  specific?: string, // incorrect value returned from call to printWithType
): string =>
  `${hint}\n\n${chalk.bold('Matcher error')}: ${generic}${
    typeof specific === 'string' ? `\n\n${specific}` : ''
  }`;

// Display assertion for the report when a test fails.
// New format: rejects/resolves, not, and matcher name have black color
// Old format: matcher name has dim color
export const matcherHint = (
  matcherName: string,
  received = 'received',
  expected = 'expected',
  options: MatcherHintOptions = {},
): string => {
  const {
    comment = '',
    expectedColor = EXPECTED_COLOR,
    isDirectExpectCall = false, // seems redundant with received === ''
    isNot = false,
    promise = '',
    receivedColor = RECEIVED_COLOR,
    secondArgument = '',
    secondArgumentColor = EXPECTED_COLOR,
  } = options;
  let hint = '';
  let dimString = 'expect'; // concatenate adjacent dim substrings

  if (!isDirectExpectCall && received !== '') {
    hint += DIM_COLOR(`${dimString}(`) + receivedColor(received);
    dimString = ')';
  }

  if (promise !== '') {
    hint += DIM_COLOR(`${dimString}.`) + promise;
    dimString = '';
  }

  if (isNot) {
    hint += `${DIM_COLOR(`${dimString}.`)}not`;
    dimString = '';
  }

  if (matcherName.includes('.')) {
    // Old format: for backward compatibility,
    // especially without promise or isNot options
    dimString += matcherName;
  } else {
    // New format: omit period from matcherName arg
    hint += DIM_COLOR(`${dimString}.`) + matcherName;
    dimString = '';
  }

  if (expected === '') {
    dimString += '()';
  } else {
    hint += DIM_COLOR(`${dimString}(`) + expectedColor(expected);
    if (secondArgument) {
      hint += DIM_COLOR(', ') + secondArgumentColor(secondArgument);
    }
    dimString = ')';
  }

  if (comment !== '') {
    dimString += ` // ${comment}`;
  }

  if (dimString !== '') {
    hint += DIM_COLOR(dimString);
  }

  return hint;
};
