/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

export default class ErrorWithStack extends Error {
  constructor(
    message: string | undefined,
    callsite: (...args: Array<any>) => unknown,
    stackLimit?: number,
  ) {
    // Ensure we have a large stack length so we get full details.
    const originalStackLimit = Error.stackTraceLimit;
    const stackLimitForCapture = stackLimit
      ? Math.max(stackLimit, originalStackLimit || 10)
      : originalStackLimit;

    const canCaptureStackTrace = typeof Error.captureStackTrace === 'function';

    // `captureStackTrace` replaces the stack that `super()` captures.
    Error.stackTraceLimit = canCaptureStackTrace ? 0 : stackLimitForCapture;
    super(message);
    if (canCaptureStackTrace) {
      Error.stackTraceLimit = stackLimitForCapture;
      Error.captureStackTrace(this, callsite);
    }

    Error.stackTraceLimit = originalStackLimit;
  }
}
