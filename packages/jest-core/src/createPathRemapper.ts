/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import {pathToFileURL} from 'node:url';
import {escapeStrForRegex} from 'jest-regex-util';

export type PathRemapper = {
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

/** Both directories have to be from the same kind of system. */
export function createPathRemapper(
  savedRoot: string,
  currentRoot: string,
): PathRemapper {
  if (savedRoot === currentRoot) {
    return {remapPath: filePath => filePath, remapStack: stack => stack};
  }

  const windows = isWindowsPath(savedRoot);
  const platformPath = windows ? path.win32 : path.posix;
  const [from, to] = findDifferingDirectories(
    savedRoot,
    currentRoot,
    platformPath,
  );
  // Through a file, because Node ends the URL of a drive with two slashes
  const [fromUrl, toUrl] = [from, to].map(directory =>
    pathToFileURL(platformPath.join(directory, 'file'), {windows}).href.slice(
      0,
      -'/file'.length,
    ),
  );
  const toDirectory = withoutTrailingSeparator(to);
  const separator = windows ? String.raw`[\\/]` : '/';
  const fromPattern = withoutTrailingSeparator(from)
    .split(windows ? /[/\\]/ : '/')
    .map(escapeStrForRegex)
    .join(separator);
  const createPattern = (start: string, flags: string) =>
    new RegExp(
      `${start}${fromPattern}(${separator})`,
      windows ? `${flags}i` : flags,
    );
  const pathPattern = createPattern('^', '');
  const pathInStackPattern = createPattern(String.raw`(?<![\w./\\:-])`, 'g');

  // Tools can write Windows paths with forward slashes
  const replacePath = (_match: string, usedSeparator: string) =>
    windows && usedSeparator === '/'
      ? `${toDirectory.replaceAll('\\', '/')}/`
      : toDirectory + usedSeparator;

  return {
    remapPath(filePath) {
      if (filePath === from) {
        return to;
      }
      return filePath.startsWith(`${fromUrl}/`)
        ? toUrl + filePath.slice(fromUrl.length)
        : filePath.replace(pathPattern, replacePath);
    },
    remapStack: stack =>
      stack
        .replaceAll(`${fromUrl}/`, () => `${toUrl}/`)
        .replaceAll(pathInStackPattern, replacePath),
  };
}
