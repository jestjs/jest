/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

type Status =
  | 'passed'
  | 'failed'
  | 'warn'
  | 'skipped'
  | 'pending'
  | 'todo'
  | 'disabled'
  | 'focused';

type Callsite = {
  column: number;
  line: number;
};

// this is here to make it possible to avoid huge dependency trees just for types
export type AssertionResult = {
  ancestorTitles: Array<string>;
  duration?: number | null;
  startAt?: number | null;
  /**
   * Whether [`test.failing()`](https://jestjs.io/docs/api#testfailingname-fn-timeout)
   * was used.
   */
  failing?: boolean;
  /**
   * The raw values of the `function` or `symbol` types will be lost in some cases
   * because it's not possible to serialize them correctly between workers.
   * However, information about them will be available in the `failureMessages`.
   */
  failureDetails: Array<unknown>;
  /**
   * How many attempts failed before the last one, with `jest.retryTimes()`. A
   * test that passed with failed attempts is flaky. Attempts in which a
   * `beforeAll` hook failed are in `retriedSetups` of the test file instead.
   */
  failedAttempts?: number;
  failureMessages: Array<string>;
  fullName: string;
  invocations?: number;
  location?: Callsite | null;
  numPassingAsserts: number;
  /**
   * Human-readable render of `retryReasons`, formatted where the errors are
   * still live so nested causes and `AggregateError` entries survive worker
   * serialization.
   */
  retryMessages?: Array<string>;
  retryReasons?: Array<string>;
  status: Status;
  title: string;
  /**
   * Set by `jest --collectTests` on a test that was discovered as selected to
   * run but never executed. Distinguishes a test reported in the `passed`
   * bucket because it would run from one that actually passed.
   */
  wouldRun?: boolean;
};

/**
 * A `describe` block whose `beforeAll` hooks failed in an attempt that
 * `jest.retryTimes()` with `entireDescribe` retried. Its tests didn't run in
 * that attempt.
 */
export type RetriedSetup = {
  /** How many attempts failed in a `beforeAll` hook before the last attempt. */
  failedAttempts: number;
  /** Whether this and the outer `beforeAll` hooks passed in the last attempt. */
  status: 'failed' | 'passed';
  /** The names of the block and the blocks around it. Empty at the top level. */
  titles: Array<string>;
};

export type SerializableError = {
  cause?: unknown;
  code?: unknown;
  errors?: Array<any>;
  message: string;
  stack: string | null | undefined;
  type?: string;
};
