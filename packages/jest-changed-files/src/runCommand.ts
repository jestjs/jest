/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {ChildProcess} from 'node:child_process';
import {x} from 'tinyexec';

/**
 * Runs a command and returns its output without the last line break. Rejects if
 * the command is missing or fails. `onStart` gets the running process.
 */
export default async function runCommand(
  command: string,
  args: Array<string>,
  nodeOptions: {cwd: string; env?: NodeJS.ProcessEnv},
  onStart?: (child: ChildProcess) => void,
): Promise<string> {
  // `nodePath` would also look for the command in `node_modules/.bin`.
  const running = x(command, args, {nodeOptions, nodePath: false});
  if (running.process) {
    onStart?.(running.process);
  }

  const {exitCode, stderr, stdout} = await running;
  if (exitCode !== 0) {
    throw new Error(
      `Command failed: ${[command, ...args].join(' ')}\n${stderr || stdout}`,
    );
  }
  return stdout.replace(/\r?\n$/, '');
}
