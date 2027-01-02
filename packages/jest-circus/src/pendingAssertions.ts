/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {jestExpect} from '@jest/expect';
import {getTestExecutionContext} from './testExecutionContext';

/**
 * Returns the errors of a test or hook that ended before its assertions
 * finished, or that made fewer or more assertions than it expected. One that
 * already failed, for example with a timeout, may have been waiting for an
 * unfinished assertion, so that gets no other error.
 */
export const takeAssertionErrors = (
  endedBlock: 'hook' | 'test',
  hasFailed: boolean,
): Array<Error> => {
  const context = getTestExecutionContext();
  const pendingAssertions = context?.pendingAssertions ?? [];

  const errors: Array<Error> = [];
  let hadPending = false;
  let firstNestedId = Infinity;
  // Backwards, since a matcher makes its assertions before its own is added.
  for (let index = pendingAssertions.length - 1; index >= 0; index--) {
    const pending = pendingAssertions[index];
    if (!pending) {
      continue;
    }
    hadPending = true;
    // The test fails either way, so a later failure must not end the process.
    Promise.resolve(pending.promise).catch(() => undefined);
    if (hasFailed || !pending.error || pending.id >= firstNestedId) {
      continue;
    }
    firstNestedId = pending.firstNestedId;
    // A new error, since `expect` changes its own if the assertion fails later.
    const message = `The ${endedBlock} ended before this assertion finished. Make sure that the ${endedBlock} waits for it, usually with \`await\` before \`expect\`.`;
    const error = new Error(message);
    error.stack = pending.error.stack?.replace(
      /^Error:?\s*\n/,
      `Error: ${message}\n`,
    );
    pending.error = null;
    errors.unshift(error);
  }

  const {isExpectingAssertions} = jestExpect.getState();
  const failures = jestExpect.extractExpectedAssertionsErrors();
  // Only show errors from `expect.hasAssertions()` when no other failure has happened.
  if (!isExpectingAssertions || (!hasFailed && errors.length === 0)) {
    errors.push(...failures.map(({error}) => error));
  }

  if (context && hadPending) {
    // The unfinished code can go on during the next test, for example in an
    // async matcher, and `expect` calls there must not count for that test. The
    // list of suppressed errors stays the same, so the test that runs then still
    // reports a failure there that doesn't throw. Otherwise nothing would.
    context.matcherState = {...jestExpect.getState()};
  }
  return errors;
};

/**
 * A `test.failing` test that failed may have been waiting for its unfinished
 * assertions. Those of its hooks are from before `firstIndex`, or come later.
 */
export const ignorePendingAssertions = (firstIndex: number): void => {
  const pendingAssertions = getTestExecutionContext()?.pendingAssertions ?? [];
  for (let index = firstIndex; index < pendingAssertions.length; index++) {
    const pending = pendingAssertions[index];
    if (pending) {
      pending.error = null;
    }
  }
};
