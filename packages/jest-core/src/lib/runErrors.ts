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
  console.error(chalk.red((error as Error | undefined)?.stack || error));
}

/**
 * Whether Jest already printed the error that `runCLI` rejected with. It does
 * that if a `globalTeardown` still had to run after the error.
 */
export function isPrintedError(error: unknown): boolean {
  return printedError !== undefined && printedError.error === error;
}

/** The errors of one run, which are printed before anything else can hang. */
export class RunErrors {
  private readonly _errors: Array<unknown> = [];
  private _printedCount = 0;

  constructor(private readonly _print: (error: unknown) => void) {
    printedError = undefined;
  }

  get hasErrors(): boolean {
    return this._errors.length > 0;
  }

  add(error: unknown): void {
    this._errors.push(error);
  }

  print(): void {
    for (const error of this._errors.slice(this._printedCount)) {
      try {
        this._print(error);
      } catch {
        console.error(chalk.red('Jest: Got an error that cannot be printed'));
      }
    }
    this._printedCount = this._errors.length;
  }

  throwFirst(): void {
    if (this._errors.length === 0) {
      return;
    }
    if (this._errors.length > 1) {
      // The caller gets only the first one.
      this.print();
    }
    const [error] = this._errors;
    if (this._printedCount > 0) {
      printedError = {error};
    }
    throw error;
  }
}
