/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {Circus} from '@jest/types';

export type StackFormatter = (
  error: Error,
  frames: Array<NodeJS.CallSite>,
) => string;

// Formatting costs time for every frame.
const MAX_FRAMES = 10;

let formatStack: StackFormatter | undefined;

export const setStackFormatter = (
  formatter: StackFormatter | undefined,
): void => {
  formatStack = formatter;
};

/**
 * Formats the stacks of tests and hooks. Until then, V8 keeps the function of
 * every frame, such as the callbacks of the enclosing describes, and the
 * variables they close over.
 */
export const formatStacks = (errors: Array<Circus.Exception>): void => {
  for (const error of errors) {
    try {
      void error?.stack;
    } catch {
      // The formatter in `Error.prepareStackTrace` can come from a test.
    }
  }
};

/** Formats the stacks as `formatStacks` does, but only their first frames. */
export const formatShortStacks = (errors: Array<Circus.Exception>): void => {
  const format = formatStack;
  const original = Object.getOwnPropertyDescriptor(Error, 'prepareStackTrace');
  const canReplaceFormatter = original
    ? original.configurable
    : Object.isExtensible(Error);
  if (!format || !canReplaceFormatter) {
    formatStacks(errors);
    return;
  }

  Object.defineProperty(Error, 'prepareStackTrace', {
    configurable: true,
    value: (error: Error, frames: Array<NodeJS.CallSite>) =>
      format(error, frames.slice(0, MAX_FRAMES)),
  });
  try {
    formatStacks(errors);
  } finally {
    if (original) {
      Object.defineProperty(Error, 'prepareStackTrace', original);
    } else {
      Reflect.deleteProperty(Error, 'prepareStackTrace');
    }
  }
};
