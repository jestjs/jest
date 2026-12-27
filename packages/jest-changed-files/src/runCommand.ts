/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 */

import {
  type ChildProcess,
  type ExecFileOptions,
  execFile,
} from 'node:child_process';
import {promisify} from 'node:util';

const execFileAsync = promisify(execFile);

const MAX_OUTPUT_BYTES = 100_000_000;

/**
 * Runs a command and returns its output without the last line break. Rejects if
 * the command is missing or fails. `child` is the running process.
 */
export default function runCommand(
  command: string,
  args: Array<string>,
  options: Pick<ExecFileOptions, 'cwd' | 'env'>,
): Promise<string> & {child: ChildProcess} {
  const running = execFileAsync(command, args, {
    ...options,
    encoding: 'utf8',
    maxBuffer: MAX_OUTPUT_BYTES,
    windowsHide: true,
  });

  return Object.assign(
    running.then(({stdout}) => stdout.replace(/\r?\n$/, '')),
    {child: running.child},
  );
}
