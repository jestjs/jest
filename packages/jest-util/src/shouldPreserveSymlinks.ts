/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

function getNodeOptions(): Array<string> {
  // Node splits the variable at spaces outside double quotes.
  const options =
    process.env.NODE_OPTIONS?.match(/(?:[^\s"]|"(?:\\.|[^"\\])*")+/g) ?? [];

  return options.map(option => option.replaceAll('"', ''));
}

/**
 * Whether Node was started with `--preserve-symlinks` / `NODE_PRESERVE_SYMLINKS`.
 *
 * @see https://nodejs.org/api/cli.html#--preserve-symlinks
 */
export default function shouldPreserveSymlinks(): boolean {
  // on only when exactly `1`
  let preserveSymlinks = process.env.NODE_PRESERVE_SYMLINKS === '1';

  // The last flag wins, and the command line comes after `NODE_OPTIONS`.
  for (const option of [...getNodeOptions(), ...process.execArgv]) {
    const flag = option.replaceAll('_', '-');

    if (flag === '--preserve-symlinks') {
      preserveSymlinks = true;
    } else if (flag === '--no-preserve-symlinks') {
      preserveSymlinks = false;
    }
  }

  return preserveSymlinks;
}
