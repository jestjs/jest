/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import chalk from 'chalk';
import {getType} from '@jest/get-type';
import {
  type NewPlugin,
  type PrettyFormatOptions,
  format as prettyFormat,
  plugins as prettyFormatPlugins,
} from 'pretty-format';
import {DIFF_DELETE, DIFF_EQUAL, DIFF_INSERT, Diff} from './cleanupSemantic';
import {NO_DIFF_MESSAGE, SIMILAR_MESSAGE} from './constants';
import {
  diffLinesRaw,
  diffLinesUnified,
  diffLinesUnified2,
  printDiffLines,
} from './diffLines';
import {escapeControlCharacters} from './escapeControlCharacters';
import {normalizeDiffOptions} from './normalizeDiffOptions';
import {diffStringsRaw, diffStringsUnified} from './printDiffs';
import type {DiffOptions} from './types';

export type {DiffOptions, DiffOptionsColor} from './types';

export {diffLinesRaw, diffLinesUnified, diffLinesUnified2, printDiffLines};
export {diffStringsRaw, diffStringsUnified};
export {DIFF_DELETE, DIFF_EQUAL, DIFF_INSERT, Diff};

const getCommonMessage = (message: string, options?: DiffOptions) => {
  const {commonColor} = normalizeDiffOptions(options);
  return commonColor(message);
};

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
const FORMAT_OPTIONS = {
  plugins: PLUGINS,
};
const FALLBACK_FORMAT_OPTIONS = {
  callToJSON: false,
  maxDepth: 10,
  plugins: PLUGINS,
};

// Generate a string that will highlight the difference between two values
// with green and red. (similar to how github does code diffing)
// eslint-disable-next-line @typescript-eslint/explicit-module-boundary-types
export function diff(a: any, b: any, options?: DiffOptions): string | null {
  if (Object.is(a, b)) {
    return getCommonMessage(NO_DIFF_MESSAGE, options);
  }

  const aType = getType(a);
  let expectedType = aType;
  let omitDifference = false;
  if (aType === 'object' && typeof a.asymmetricMatch === 'function') {
    if (
      // Do not know expected type of user-defined asymmetric matcher.
      a.$$typeof !== Symbol.for('jest.asymmetricMatcher') ||
      // For example, expect.anything() matches either null or undefined
      typeof a.getExpectedType !== 'function'
    ) {
      return null;
    }
    expectedType = a.getExpectedType();
    // Primitive types boolean and number omit difference below.
    // For example, omit difference for expect.stringMatching(regexp)
    omitDifference = expectedType === 'string';
  }

  if (expectedType !== getType(b)) {
    return (
      '  Comparing two different types of values.' +
      ` Expected ${chalk.green(expectedType)} but ` +
      `received ${chalk.red(getType(b))}.`
    );
  }

  if (omitDifference) {
    return null;
  }

  switch (aType) {
    case 'string':
      return diffLinesUnified(
        escapeControlCharacters(a).split('\n'),
        escapeControlCharacters(b).split('\n'),
        options,
      );
    case 'boolean':
    case 'number':
      return comparePrimitive(a, b, options);
    case 'map':
      return compareObjects(sortMap(a), sortMap(b), options);
    case 'set':
      return compareObjects(sortSet(a), sortSet(b), options);
    default:
      return compareObjects(a, b, options);
  }
}

function comparePrimitive(
  a: number | boolean,
  b: number | boolean,
  options?: DiffOptions,
) {
  const aFormat = prettyFormat(a, FORMAT_OPTIONS);
  const bFormat = prettyFormat(b, FORMAT_OPTIONS);
  return aFormat === bFormat
    ? getCommonMessage(NO_DIFF_MESSAGE, options)
    : diffLinesUnified(aFormat.split('\n'), bFormat.split('\n'), options);
}

// The default comparator coerces each element with implicit `ToString`, which
// throws for a symbol. Insertion order is a better fallback than no diff.
function sortForDiff<T>(values: Array<T>): Array<T> {
  try {
    return [...values].sort();
  } catch {
    return values;
  }
}

function sortMap(map: Map<unknown, unknown>) {
  return new Map(sortForDiff([...map]));
}

function sortSet(set: Set<unknown>) {
  return new Set(sortForDiff([...set]));
}

function compareObjects(
  a: Record<string, any>,
  b: Record<string, any>,
  options?: DiffOptions,
) {
  let difference;
  let hasThrown = false;

  try {
    const formatOptions = getFormatOptions(FORMAT_OPTIONS, options);
    difference = getObjectsDifference(a, b, formatOptions, options);
  } catch {
    hasThrown = true;
  }

  const noDiffMessage = getCommonMessage(NO_DIFF_MESSAGE, options);
  // If the comparison yields no results, compare again but this time
  // without calling `toJSON`. It's also possible that toJSON might throw.
  if (difference === undefined || difference === noDiffMessage) {
    const formatOptions = getFormatOptions(FALLBACK_FORMAT_OPTIONS, options);
    difference = getObjectsDifference(a, b, formatOptions, options);

    if (difference !== noDiffMessage && !hasThrown) {
      difference = `${getCommonMessage(
        SIMILAR_MESSAGE,
        options,
      )}\n\n${difference}`;
    }
  }

  return difference;
}

function getFormatOptions(
  formatOptions: PrettyFormatOptions,
  options?: DiffOptions,
): PrettyFormatOptions {
  const {compareKeys} = normalizeDiffOptions(options);

  return {
    ...formatOptions,
    compareKeys,
  };
}

// Stands for one level of indentation, so that a value is formatted only once
// to get its lines with and without indentation.
const INDENT_MARK = '\u0091\u0086\u0087';

type FormattedLines = {
  compare: Array<string>;
  display: Array<string>;
};

function formatWithIndentMarks(
  value: unknown,
  formatOptions: PrettyFormatOptions,
): string {
  let thrown: unknown;
  const markIndentation: NewPlugin = {
    serialize(val, config, indentation, depth, refs, printer) {
      const markedConfig = {...config, indent: INDENT_MARK, plugins: PLUGINS};
      try {
        return printer(val, markedConfig, indentation, depth, refs);
      } catch (error) {
        thrown = error;
        throw error;
      }
    },
    test: () => true,
  };

  try {
    return prettyFormat(value, {...formatOptions, plugins: [markIndentation]});
  } catch {
    // `pretty-format` replaces errors that a plugin throws.
    throw thrown;
  }
}

function getFormattedLines(formatted: string): FormattedLines {
  const compare: Array<string> = [];
  const display: Array<string> = [];
  for (const line of formatted.split('\n')) {
    let indentation = '';
    let start = 0;
    while (line.startsWith(INDENT_MARK, start)) {
      indentation += '  ';
      start += INDENT_MARK.length;
    }
    const content = line.slice(start);
    compare.push(content);
    display.push(indentation + content);
  }
  return {compare, display};
}

function getObjectsDifference(
  a: Record<string, any>,
  b: Record<string, any>,
  formatOptions: PrettyFormatOptions,
  options?: DiffOptions,
): string {
  const aFormatted = formatWithIndentMarks(a, formatOptions);
  const bFormatted = formatWithIndentMarks(b, formatOptions);

  if (aFormatted === bFormatted) {
    return getCommonMessage(NO_DIFF_MESSAGE, options);
  }

  const aLines = getFormattedLines(aFormatted);
  const bLines = getFormattedLines(bFormatted);

  if (
    aLines.compare.length === bLines.compare.length &&
    aLines.compare.every((line, index) => line === bLines.compare[index])
  ) {
    return getCommonMessage(NO_DIFF_MESSAGE, options);
  }

  return diffLinesUnified2(
    aLines.display,
    bLines.display,
    aLines.compare,
    bLines.compare,
    options,
  );
}
