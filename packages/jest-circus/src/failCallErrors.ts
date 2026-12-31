/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {Circus} from '@jest/types';

const failCallErrors = new WeakSet<Error>();

export const markAsFailCallError = (error: Error): void => {
  failCallErrors.add(error);
};

// `fail()` is an expected failure in `test.failing`, unlike the other errors
// that can be on a test before its function has settled.
export const discardFailCallErrors = (test: Circus.TestEntry): boolean => {
  const remainingErrors = test.errors.filter(
    error => !failCallErrors.has(error),
  );
  const hasFailCallErrors = remainingErrors.length < test.errors.length;
  test.errors = remainingErrors;
  return hasFailCallErrors;
};
