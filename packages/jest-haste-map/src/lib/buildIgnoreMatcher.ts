/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import type {HasteRegExp} from '../types';

const NODE_MODULES = `${path.sep}node_modules${path.sep}`;

export function buildIgnoreMatcher(
  ignorePattern: HasteRegExp | undefined,
  retainAllFiles: boolean,
): (filePath: string) => boolean {
  return (filePath: string) => {
    const ignoreMatched =
      ignorePattern instanceof RegExp
        ? ignorePattern.test(filePath)
        : ignorePattern && ignorePattern(filePath);
    return (
      Boolean(ignoreMatched) ||
      (!retainAllFiles && filePath.includes(NODE_MODULES))
    );
  };
}

// A match of such a pattern on a path holds for every longer path. `$`, `\b`
// and a lookahead can match a directory and not the files in it.
const DEPENDS_ON_WHAT_FOLLOWS_RE = /\$|\\b|\(\?[=!]/i;

export function matchesEveryPathBelow(pattern: RegExp): boolean {
  // An escaped backslash before `b` is a Windows path separator.
  const source = pattern.source.replaceAll('\\\\', '');
  return !DEPENDS_ON_WHAT_FOLLOWS_RE.test(source);
}

// For directory paths that end in a separator. Without a pattern that can
// answer for a whole directory, there is no matcher.
export function buildDirectoryIgnoreMatcher(
  ignorePattern: HasteRegExp | undefined,
): ((directoryPath: string) => boolean) | undefined {
  if (
    !(ignorePattern instanceof RegExp) ||
    !matchesEveryPathBelow(ignorePattern)
  ) {
    return undefined;
  }
  return directoryPath => ignorePattern.test(directoryPath);
}
