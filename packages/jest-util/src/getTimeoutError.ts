/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// Node runs a timer with a longer delay after 1 ms.
const MAX_TIMEOUT = 2 ** 31 - 1;

/** Returns what is wrong with a timeout, or `undefined` if it can be used. */
export default function getTimeoutError(timeout: unknown): string | undefined {
  if (
    timeout === undefined ||
    timeout === null ||
    (typeof timeout === 'number' && timeout >= 0 && timeout <= MAX_TIMEOUT)
  ) {
    return undefined;
  }

  const value =
    typeof timeout === 'number' ? timeout : `a value of type ${typeof timeout}`;

  return `Invalid timeout, ${value}. It must be a number of milliseconds from 0 to ${MAX_TIMEOUT}.`;
}
