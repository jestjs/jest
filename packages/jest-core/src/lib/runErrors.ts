/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import chalk from 'chalk';
import {clearLine} from 'jest-util';

let printedError: {error: unknown} | undefined;

export function printRunError(error: unknown): void {
  clearLine(process.stderr);
  clearLine(process.stdout);
  let text: string;
  try {
    text = chalk.red((error as Error | undefined)?.stack || error);
  } catch {
    text = chalk.red('Jest: Got an error that cannot be printed');
  }
  console.error(text);
}

export function throwPrintedError(error: unknown): never {
  printedError = {error};
  throw error;
}

// Whether Jest already printed the error that `runCLI` rejected with.
export function isPrintedError(error: unknown): boolean {
  return printedError !== undefined && printedError.error === error;
}
