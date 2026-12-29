/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Whether Node was started with `--preserve-symlinks` / `NODE_PRESERVE_SYMLINKS`.
 *
 * @see https://nodejs.org/api/cli.html#--preserve-symlinks
 */
export default function shouldPreserveSymlinks(): boolean {
  if (
    // on only when exactly `1`
    process.env.NODE_PRESERVE_SYMLINKS === '1' ||
    // matched exactly so `--preserve-symlinks-main` (entry point only) is excluded
    process.execArgv.includes('--preserve-symlinks')
  ) {
    return true;
  }

  return (process.env.NODE_OPTIONS ?? '')
    .split(/\s+/)
    .includes('--preserve-symlinks');
}
