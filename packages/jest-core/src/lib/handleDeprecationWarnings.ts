/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {ReadStream, WriteStream} from 'node:tty';
import chalk from 'chalk';
import {KEYS} from 'jest-watcher';

/** Resolves with `false` if the user chooses to exit. */
export default function handleDeprecationWarnings(
  pipe: WriteStream,
  stdin: ReadStream = process.stdin,
): Promise<boolean> {
  return new Promise(resolve => {
    if (typeof stdin.setRawMode === 'function') {
      const messages = [
        chalk.red('There are deprecation warnings.\n'),
        `${chalk.dim(' \u203A Press ')}Enter${chalk.dim(' to continue.')}`,
        `${chalk.dim(' \u203A Press ')}Esc${chalk.dim(' to exit.')}`,
      ];

      pipe.write(messages.join('\n'));

      const wasRaw = stdin.isRaw;
      const wasFlowing = stdin.readableFlowing === true;
      const finish = (shouldContinue: boolean) => {
        stdin.off('data', onData);
        if (!wasFlowing) {
          stdin.pause();
        }
        stdin.setRawMode(wasRaw);
        resolve(shouldContinue);
      };
      // this is a string since we set encoding below
      const onData = (key: string) => {
        if (key === KEYS.ENTER) {
          finish(true);
        } else if (
          [KEYS.ESCAPE, KEYS.CONTROL_C, KEYS.CONTROL_D].includes(key)
        ) {
          finish(false);
        }
      };

      stdin.setRawMode(true);
      stdin.resume();
      stdin.setEncoding('utf8');
      stdin.on('data', onData);
    } else {
      resolve(true);
    }
  });
}
