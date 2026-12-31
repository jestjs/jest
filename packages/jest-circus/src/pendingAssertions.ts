/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {jestExpect} from '@jest/expect';
import {getTestExecutionContext} from './testExecutionContext';

/**
 * Returns an error for each assertion that still waits for a promise, now that
 * its test or hook ended. One that already failed, for example with a timeout,
 * may have been waiting for the assertion, so that gets no other error.
 */
export const takePendingAssertionErrors = (
  endedBlock: 'hook' | 'test',
  hasFailed: boolean,
): Array<Error> => {
  const {pendingAssertions = []} = jestExpect.getState();
  jestExpect.setState({pendingAssertions: []});

  const errors: Array<Error> = [];
  for (const pending of pendingAssertions) {
    if (!pending) {
      continue;
    }
    const {error, promise} = pending;
    pending.abandoned = true;
    // The test fails either way, so a later failure must not end the process.
    Promise.resolve(promise).catch(() => undefined);
    if (hasFailed) {
      continue;
    }
    error.message = `The ${endedBlock} ended before this assertion finished. Add \`await\` before \`expect\`, or return the promise.`;
    errors.push(error);
  }
  return errors;
};

/**
 * Gives a test or hook that ended before an assertion finished its own state.
 * Its code can go on during the next test, for example in an async matcher, and
 * `expect` calls there must not count for that test. It keeps the same list of
 * suppressed errors, so the test that runs then still reports a failure there
 * that doesn't throw. Otherwise nothing would.
 */
export const isolateAbandonedAssertions = (hadPending: boolean): void => {
  const context = getTestExecutionContext();
  if (hadPending && context) {
    context.matcherState = {
      ...jestExpect.getState(),
      pendingAssertions: [],
    };
  }
};

export const hasPendingAssertions = (): boolean => {
  const {pendingAssertions = []} = jestExpect.getState();
  // Not `some`, since a test can mock the methods of built-ins.
  for (const pending of pendingAssertions) {
    if (pending) {
      return true;
    }
  }
  return false;
};
