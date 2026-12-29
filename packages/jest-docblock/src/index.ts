/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {EOL} from 'node:os';
import detectNewline from 'detect-newline';

export type Pragmas = Record<string, string | Array<string>>;

const commentEndRe = /\*\/$/;
const commentStartRe = /^\/\*\*?/;
const docblockRe = /^\s*\/\*\*?(?:.|\r?\n)*?\*\//;
const jsonPragmaRe = /^ *@\S+ +(?=[[{])/;
const jsonTokenRe = /"(?:\\.|[^"\\])*"|\/\/|[[\]{}]/g;
const lineCommentRe = /(?:^|(?<!\s)\s+)\/\/[^\n\r]*/g;
const ltrimNewlineRe = /^(?:\r?\n)+/;
const multilineRe =
  // eslint-disable-next-line regexp/no-super-linear-backtracking -- docblocks are short
  /(?:^|\r?\n) *(@[^\n\r]*?) *\r?\n *(?![^\n\r@]*\/\/)([^\s@][^\n\r@]+?) *\r?\n/g;
const propertyRe = /(?:^|\r?\n) *@(\S+) *([^\n\r]*)/g;
const stringStartRe = /(\r?\n|^) *\* ?/g;
const STRING_ARRAY: ReadonlyArray<string> = [];

export function extract(contents: string): string {
  const match = docblockRe.exec(contents);
  return match ? match[0].trimStart() : '';
}

export function strip(contents: string): string {
  const matchResult = docblockRe.exec(contents);
  const match = matchResult?.[0];
  return match == null ? contents : contents.slice(match.length);
}

export function parse(docblock: string): Pragmas {
  return parseWithComments(docblock).pragmas;
}

export function parseWithComments(docblock: string): {
  comments: string;
  pragmas: Pragmas;
} {
  const line = detectNewline(docblock) ?? EOL;

  docblock = docblock
    .replace(commentStartRe, '')
    .replace(commentEndRe, '')
    .replaceAll(stringStartRe, '$1');

  docblock = joinJsonPragmaLines(docblock);

  // Normalize multi-line directives
  let prev = '';
  while (prev !== docblock) {
    prev = docblock;
    docblock = docblock.replaceAll(multilineRe, `${line}$1 $2${line}`);
  }
  docblock = docblock.replace(ltrimNewlineRe, '').trimEnd();

  const result = Object.create(null) as Pragmas;
  const comments = docblock
    .replaceAll(propertyRe, '')
    .replace(ltrimNewlineRe, '')
    .trimEnd();

  let match;
  while ((match = propertyRe.exec(docblock))) {
    // strip linecomments from pragmas
    const nextPragma = match[2].replaceAll(lineCommentRe, '');
    if (
      typeof result[match[1]] === 'string' ||
      Array.isArray(result[match[1]])
    ) {
      const resultElement = result[match[1]];
      result[match[1]] = [
        ...STRING_ARRAY,
        ...(Array.isArray(resultElement) ? resultElement : [resultElement]),
        nextPragma,
      ];
    } else {
      result[match[1]] = nextPragma;
    }
  }
  return {comments, pragmas: result};
}

// `multilineRe` skips lines that JSON can contain, such as a single bracket or
// a URL, so join a JSON value here, up to the bracket that closes it.
function joinJsonPragmaLines(docblock: string): string {
  const lines = docblock.split('\n');
  const joinedLines: Array<string> = [];

  for (let index = 0; index < lines.length; index++) {
    const lastIndex = findLastJsonLine(lines, index);
    if (lastIndex === index) {
      joinedLines.push(lines[index]);
      continue;
    }
    const value = lines
      .slice(index, lastIndex + 1)
      .map(text => text.trim())
      .join(' ');
    joinedLines.push(lines[lastIndex].endsWith('\r') ? `${value}\r` : value);
    index = lastIndex;
  }

  return joinedLines.join('\n');
}

// Returns `firstIndex` if there is no JSON value to join.
function findLastJsonLine(
  lines: ReadonlyArray<string>,
  firstIndex: number,
): number {
  const pragma = jsonPragmaRe.exec(lines[firstIndex]);
  if (!pragma) {
    return firstIndex;
  }

  let depth = 0;
  for (let index = firstIndex; index < lines.length; index++) {
    const text =
      index === firstIndex
        ? lines[index].slice(pragma[0].length)
        : lines[index].trimStart();
    if (text.startsWith('@')) {
      return firstIndex;
    }
    for (const [token] of text.matchAll(jsonTokenRe)) {
      if (token === '//') {
        return firstIndex;
      }
      if (token === '{' || token === '[') {
        depth++;
      } else if (token === '}' || token === ']') {
        depth--;
      }
      if (depth === 0) {
        return index;
      }
    }
  }

  return firstIndex;
}

export function print({
  comments = '',
  pragmas = {},
}: {
  comments?: string;
  pragmas?: Pragmas;
}): string {
  const line = detectNewline(comments) ?? EOL;
  const head = '/**';
  const start = ' *';
  const tail = ' */';

  const keys = Object.keys(pragmas);

  const printedObject = keys
    .flatMap(key => printKeyValues(key, pragmas[key]))
    .map(keyValue => `${start} ${keyValue}${line}`)
    .join('');

  if (!comments) {
    if (keys.length === 0) {
      return '';
    }
    if (keys.length === 1 && !Array.isArray(pragmas[keys[0]])) {
      const value = pragmas[keys[0]];
      return `${head} ${printKeyValues(keys[0], value)[0]}${tail}`;
    }
  }

  const printedComments =
    comments
      .split(line)
      .map(textLine => `${start} ${textLine}`)
      .join(line) + line;

  return (
    head +
    line +
    (comments ? printedComments : '') +
    (comments && keys.length > 0 ? start + line : '') +
    printedObject +
    tail
  );
}

function printKeyValues(key: string, valueOrArray: string | Array<string>) {
  return [
    ...STRING_ARRAY,
    ...(Array.isArray(valueOrArray) ? valueOrArray : [valueOrArray]),
  ].map(value => `@${key} ${value}`.trim());
}
