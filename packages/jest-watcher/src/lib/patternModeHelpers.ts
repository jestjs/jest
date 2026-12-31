/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import chalk from 'chalk';
import stringLength from 'string-length';
import {specialChars} from 'jest-util';

// Terminal.app only knows the older sequences.
const isAppleTerminal = process.env.TERM_PROGRAM === 'Apple_Terminal';
const CURSOR_SAVE_POSITION = isAppleTerminal ? '\u001B7' : '\u001B[s';
const CURSOR_RESTORE_POSITION = isAppleTerminal ? '\u001B8' : '\u001B[u';

export function printPatternCaret(
  pattern: string,
  pipe: NodeJS.WritableStream,
): void {
  const inputText = `${chalk.dim(' pattern \u203A')} ${pattern}`;

  pipe.write(specialChars.ERASE_DOWN);
  pipe.write(inputText);
  pipe.write(CURSOR_SAVE_POSITION);
}

export function printRestoredPatternCaret(
  pattern: string,
  currentUsageRows: number,
  pipe: NodeJS.WritableStream,
): void {
  const inputText = `${chalk.dim(' pattern \u203A')} ${pattern}`;

  // Move the cursor to the end of the text. Rows and columns start at one.
  pipe.write(`\u001B[${currentUsageRows};${stringLength(inputText) + 1}H`);
  pipe.write(CURSOR_RESTORE_POSITION);
}
