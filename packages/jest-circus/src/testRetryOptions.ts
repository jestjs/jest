/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {Circus, Global} from '@jest/types';
import {getState} from './state';
import {
  LOG_ERRORS_BEFORE_RETRY,
  RETRY_IMMEDIATELY,
  RETRY_TIMES,
  WAIT_BEFORE_RETRY,
} from './types';

// `Infinity` must not retry forever. The conversion to a string is left to
// `parseInt`, because a test can mock the global `String`.
const toInteger = (value: unknown): number =>
  Number.parseInt(value as string, 10) || 0;

const findOptions = (
  describeBlock: Circus.DescribeBlock,
): Partial<Circus.TestRetryOptions> => {
  const {testRetryOptions} = getState();
  let block: Circus.DescribeBlock | undefined = describeBlock;
  while (block) {
    const options = testRetryOptions.get(block);
    if (options) {
      return options;
    }
    block = block.parent;
  }

  // Set by a `jest.retryTimes()` in `setupFiles`, which run before this package
  // loads.
  const globals = globalThis as Global.Global & Record<symbol, any>;
  return {
    logErrorsBeforeRetry: globals[LOG_ERRORS_BEFORE_RETRY],
    numRetries: globals[RETRY_TIMES],
    retryImmediately: globals[RETRY_IMMEDIATELY],
    waitBeforeRetry: globals[WAIT_BEFORE_RETRY],
  };
};

/**
 * The options for the tests of a block: those of the closest block that called
 * `jest.retryTimes()`, or else those of the file.
 */
export const getTestRetryOptions = (
  describeBlock: Circus.DescribeBlock,
): Required<Circus.TestRetryOptions> => {
  const options = findOptions(describeBlock);
  // Not `Boolean()`, which a test can mock too.
  return {
    logErrorsBeforeRetry: !!options.logErrorsBeforeRetry,
    numRetries: toInteger(options.numRetries),
    retryImmediately: !!options.retryImmediately,
    waitBeforeRetry: toInteger(options.waitBeforeRetry),
  };
};
