/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

const relativeOrAbsoluteRegex = /^\.{0,2}\//;
const encodedSeparatorRegex = /%2f|%5c/i;

// Node resolves a relative or absolute specifier as a URL, so percent-encoding
// in it names the decoded file: `./a%20b.mjs` is the file `a b.mjs`.
export function decodeRelativeSpecifier(specifierPath: string): string {
  if (
    !specifierPath.includes('%') ||
    !relativeOrAbsoluteRegex.test(specifierPath)
  ) {
    return specifierPath;
  }
  if (encodedSeparatorRegex.test(specifierPath)) {
    const error: NodeJS.ErrnoException = new TypeError(
      `Invalid module "${specifierPath}" must not include encoded "/" or "\\" characters`,
    );
    error.code = 'ERR_INVALID_MODULE_SPECIFIER';
    throw error;
  }
  return decodeURIComponent(specifierPath);
}
