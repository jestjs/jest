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
): string => {
  // Sort keys longest-first so an overlapping key like `a|b` wins over `a`,
  // regardless of object property insertion order.
  const keys = Object.keys(template)
    .filter(key => key.length > 0)
    .sort((a, b) => b.length - a.length);

  if (keys.length === 0) {
    return title.replace('$#', `${index}`);
  }

  // A dotted column must not match inside a longer path segment.
  const alternation = keys
    .map(key =>
      key.includes('.')
        ? `${escapeStrForRegex(key)}(?!\\w)`
        : escapeStrForRegex(key),
    )
    .join('|');

  const variable = new RegExp(`\\$(${alternation})(?:\\.?\\w)*`, 'g');

  return title
    .replaceAll(variable, (match, key: string) => {
      // Only dots after the matched column name separate path segments.
      const keyPath = match.slice(key.length + 1).split('.');
      keyPath[0] = key + keyPath[0];
      const value = getPath(template, keyPath);

      return isPrimitive(value)
        ? String(value)
        : pretty(value, {maxDepth: 1, min: true});
    })
    .replace('$#', `${index}`);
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
