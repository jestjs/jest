/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 */

import {isPrimitive} from '@jest/get-type';
import {escapeStrForRegex} from 'jest-regex-util';
import {format as pretty} from 'pretty-format';

export type Template = Record<string, unknown>;
export type Templates = Array<Template>;
export type Headings = Array<string>;

export const interpolateVariables = (
  title: string,
  template: Template,
  index: number,
  {unescapePercent = false} = {},
): string => {
  // Sort keys longest-first so an overlapping key like `a|b` wins over `a`,
  // regardless of object property insertion order.
  const keys = Object.keys(template)
    .filter(key => key.length > 0)
    .sort((a, b) => b.length - a.length);

  if (keys.length === 0) {
    const indexedTitle = title.replaceAll('$#', `${index}`);
    return unescapePercent ? indexedTitle.replaceAll('%%', '%') : indexedTitle;
  }

  // Replace columns, `$#` and `%%` in one pass, so text that came from a value
  // is never read as a placeholder. A column named `#` keeps its value.
  const alternation = keys.map(escapeStrForRegex).join('|');
  // A column must not match inside a longer path segment.
  const placeholder = new RegExp(
    `\\$(?:(${alternation})(?!\\w)(?:\\.\\w+)*|#)${unescapePercent ? '|%%' : ''}`,
    'g',
  );

  return title.replaceAll(placeholder, (match, key: string | undefined) => {
    if (match === '%%') return '%';
    if (key === undefined) return `${index}`;

    // The suffix is empty or starts with a dot, so its first part is empty.
    const keyPath = match.slice(key.length + 1).split('.');
    keyPath[0] = key;
    const value = getPath(template, keyPath);

    return isPrimitive(value)
      ? String(value)
      : pretty(value, {maxDepth: 1, min: true});
  });
};

/* eslint import-x/export: 0*/
export function getPath<
  Obj extends Template,
  A extends keyof Obj,
  B extends keyof Obj[A],
  C extends keyof Obj[A][B],
  D extends keyof Obj[A][B][C],
  E extends keyof Obj[A][B][C][D],
>(obj: Obj, path: [A, B, C, D, E]): Obj[A][B][C][D][E];
export function getPath<
  Obj extends Template,
  A extends keyof Obj,
  B extends keyof Obj[A],
  C extends keyof Obj[A][B],
  D extends keyof Obj[A][B][C],
>(obj: Obj, path: [A, B, C, D]): Obj[A][B][C][D];
export function getPath<
  Obj extends Template,
  A extends keyof Obj,
  B extends keyof Obj[A],
  C extends keyof Obj[A][B],
>(obj: Obj, path: [A, B, C]): Obj[A][B][C];
export function getPath<
  Obj extends Template,
  A extends keyof Obj,
  B extends keyof Obj[A],
>(obj: Obj, path: [A, B]): Obj[A][B];
export function getPath<Obj extends Template, A extends keyof Obj>(
  obj: Obj,
  path: [A],
): Obj[A];
export function getPath<Obj extends Template>(
  obj: Obj,
  path: Array<string>,
): unknown;
export function getPath(template: Template, path: Array<string>): unknown {
  let current = template;

  for (const key of path) {
    if (
      current == null ||
      !key ||
      !Object.prototype.hasOwnProperty.call(current, key)
    ) {
      break;
    }

    current = current[key] as Template;
  }

  return current ?? String(current);
}
