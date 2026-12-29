/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {jestExpect} from '@jest/expect';

/**
 * Returns an error for each assertion that still waits for a promise, now that
 * its test or hook ended.
 */
export const takePendingAssertionErrors = (
  endedBlock: 'hook' | 'test',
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
    // The test already fails, so a later failure must not end the process.
    Promise.resolve(promise).catch(() => undefined);
    error.message = `The ${endedBlock} ended before this assertion finished. Add \`await\` before \`expect\`, or return the promise.`;
    errors.push(error);
  }
  return errors;
};
