/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {escapePathForRegex, escapeStrForRegex} from 'jest-regex-util';

export type CodePath = {index: number; replacement: string; text: string};

export type PathRemapper = {
  /** Finds the strings in compiled code that start with the directory. */
  findCodePaths: (code: string) => Array<CodePath>;
  /** Compares patterns of a config, which can contain the directory. */
  isSamePattern: (saved: string, current: string) => boolean;
  /** Remaps a path or a `file:` URL. */
  remapPath: (filePath: string) => string;
  /** Remaps every path and `file:` URL in a stack trace. */
  remapStack: (stack: string) => string;
};

export const isWindowsPath = (filePath: string): boolean =>
  /^(?:[a-z]:|\\\\)/i.test(filePath);

const withoutTrailingSeparator = (directory: string) =>
  directory.replace(/[/\\]$/, '');

// The directories that differ are above the part that both paths end with, so
// files next to `rootDir` in the same checkout are remapped too.
function findDifferingDirectories(
  savedRoot: string,
  currentRoot: string,
  {basename, dirname, parse}: path.PlatformPath,
): [from: string, to: string] {
  let from = savedRoot;
  let to = currentRoot;
  while (
    basename(from) === basename(to) &&
    dirname(from) !== parse(from).root &&
    dirname(to) !== parse(to).root
  ) {
    from = dirname(from);
    to = dirname(to);
  }

  return [from, to];
}

// The ways in which the config normalization writes a directory in a pattern
const directorySpellings: Array<(directory: string) => string> = [
  directory => directory,
  escapePathForRegex,
  directory =>
    directory
      .replaceAll(path.sep, '/')
      .replaceAll(/[!()*?[\\\]{}]/g, String.raw`\$&`),
];

/** Both directories have to be from the same kind of system. */
export function createPathRemapper(
  savedRoot: string,
  currentRoot: string,
): PathRemapper {
  if (savedRoot === currentRoot) {
    return {
      findCodePaths: () => [],
      isSamePattern: (saved, current) => saved === current,
      remapPath: filePath => filePath,
      remapStack: stack => stack,
    };
  }

  const windows = isWindowsPath(savedRoot);
  const platformPath = windows ? path.win32 : path.posix;
  const [from, to] = findDifferingDirectories(
    savedRoot,
    currentRoot,
    platformPath,
  );
  const toDirectory = withoutTrailingSeparator(to);
  const separator = windows ? String.raw`[\\/]` : '/';
  const fromPattern = withoutTrailingSeparator(from)
    .split(windows ? /[/\\]/ : '/')
    .map(escapeStrForRegex)
    .join(separator);
  const flags = windows ? 'i' : '';
  const pathPattern = new RegExp(`^${fromPattern}(${separator}|$)`, flags);
  const pathInStackPattern = new RegExp(
    String.raw`(?<=^|[\s(])${fromPattern}(${separator})`,
    `gm${flags}`,
  );

  // In a string of the code, `\` is written as `\\`
  const codeSeparator = windows ? String.raw`(?:\\\\|/)` : '/';
  const codePathPattern = new RegExp(
    `${
      String.raw`(?<=["'\`])` +
      withoutTrailingSeparator(from)
        .split(windows ? /[/\\]/ : '/')
        .map(escapeStrForRegex)
        .join(codeSeparator)
    }(${codeSeparator})${String.raw`([^"'\`\n]*)`}`,
    `g${flags}`,
  );

  const replacePath = (match: string, usedSeparator: string) => {
    const replacement = usedSeparator ? toDirectory + usedSeparator : to;
    // Tools can write Windows paths with forward slashes
    return windows && (usedSeparator || match).includes('/')
      ? replacement.replaceAll('\\', '/')
      : replacement;
  };

  // Compared as paths, because one path can have several spellings as a URL
  const remapUrl = (url: string) => {
    let filePath: string;
    try {
      filePath = fileURLToPath(url, {windows});
    } catch {
      return url;
    }

    const remapped = filePath.replace(pathPattern, replacePath);
    if (remapped === filePath) {
      return url;
    }
    const {hash, search} = new URL(url);
    return pathToFileURL(remapped, {windows}).href + search + hash;
  };

  return {
    findCodePaths: code =>
      Array.from(code.matchAll(codePathPattern), match => {
        const [text, usedSeparator, rest] = match;
        const directory = windows
          ? toDirectory.replaceAll('\\', usedSeparator)
          : toDirectory;
        return {
          index: match.index,
          replacement: directory + usedSeparator + rest,
          text,
        };
      }),
    isSamePattern: (saved, current) =>
      saved === current ||
      directorySpellings.some(spell => {
        // `/app` is not the directory in `src/app/`, `**/app/` or `/app2/`
        const directoryPattern = new RegExp(
          String.raw`(?<![\w\-.*\])}])${escapeStrForRegex(spell(from))}(?![\w\-])`,
          `g${flags}`,
        );
        return saved.replaceAll(directoryPattern, () => spell(to)) === current;
      }),
    remapPath(filePath) {
      if (filePath === from) {
        return to;
      }
      return filePath.startsWith('file:')
        ? remapUrl(filePath)
        : filePath.replace(pathPattern, replacePath);
    },
    remapStack: stack =>
      stack
        .replaceAll(/file:\/\/[^\s)]+/g, remapUrl)
        .replaceAll(pathInStackPattern, replacePath),
  };
}
