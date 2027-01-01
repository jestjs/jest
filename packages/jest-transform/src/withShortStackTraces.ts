/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {isError} from 'jest-util';

const STACK_TRACE_LIMIT = 10;

const STACK_FRAME = /^\s*at /;

function countSharedFrames(
  stackLines: Array<string>,
  callerFrames: Array<string>,
): number {
  let count = Math.min(stackLines.length, callerFrames.length);
  while (
    count > 0 &&
    stackLines.slice(-count).some((line, index) => line !== callerFrames[index])
  ) {
    count--;
  }
  return count;
}

function addCallerFrames(error: Error): void {
  const caller = new Error('caller');
  Error.captureStackTrace(caller, withShortStackTraces);

  try {
    const {stack} = error;
    if (typeof stack !== 'string' || typeof caller.stack !== 'string') {
      return;
    }

    const stackLines = stack.split('\n');
    const hasFrames = STACK_FRAME.test(stackLines.at(-1)!);
    // Babel can hide all captured frames, which leaves only the header. Any
    // other stack without frames was written by the transformer.
    if (!hasFrames && stack !== String(error)) {
      return;
    }

    const callerFrames = caller.stack.split('\n').slice(1);
    const missingFrames = callerFrames.slice(
      countSharedFrames(stackLines, callerFrames),
    );
    error.stack = [...stackLines, ...missingFrames].join('\n');
  } catch {
    // `stack` can be read-only or a getter that throws.
  }
}

/**
 * Runs a sync transform with a low `Error.stackTraceLimit`. Test runs raise the
 * limit to 100, and Babel reads a stack for every file it transforms. An error
 * from the transform still gets the frames of the code that asked for it.
 */
export default function withShortStackTraces<Result>(
  transform: () => Result,
): Result {
  const {stackTraceLimit} = Error;
  Error.stackTraceLimit = Math.min(stackTraceLimit, STACK_TRACE_LIMIT);
  try {
    return transform();
  } catch (error) {
    Error.stackTraceLimit = stackTraceLimit;
    if (isError(error)) {
      addCallerFrames(error);
    }
    throw error;
  } finally {
    Error.stackTraceLimit = stackTraceLimit;
  }
}
