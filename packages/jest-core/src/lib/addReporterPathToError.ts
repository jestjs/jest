/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {inspect} from 'node:util';
import chalk from 'chalk';
import {isError} from 'jest-util';

/** Returns the error to throw, which is the original one if possible. */
export default function addReporterPathToError(
  error: unknown,
  reporterPath: string,
): Error {
  const description = `An error occurred while adding the reporter at path "${chalk.bold(
    reporterPath,
  )}".`;
  if (!isError(error)) {
    const details = typeof error === 'string' ? error : inspect(error);
    return new Error(`${description}\n${details}`, {cause: error});
  }

  const originalMessage: unknown = error.message;
  const details =
    typeof originalMessage === 'string'
      ? originalMessage
      : inspect(originalMessage);
  // A failed import is cached, so the next run in watch mode gets the same error.
  if (details.startsWith(description)) {
    return error;
  }

  const message = `${description}\n${details}`;
  const isMessageSet = Reflect.set(error, 'message', message);
  const stack = typeof error.stack === 'string' ? error.stack : undefined;
  if (isMessageSet) {
    // The stack has the old message if something read it before.
    if (stack && !stack.includes(description)) {
      error.stack = `Error: ${description}\n${stack}`;
    }
    return error;
  }

  // The message of some errors is read-only.
  const copy = new Error(message, {cause: error});
  if (stack) {
    copy.stack = `Error: ${description}\n${stack}`;
  }
  return copy;
}
