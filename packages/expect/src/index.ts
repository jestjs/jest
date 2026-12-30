/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 */

/* eslint-disable local/prefer-spread-eventually */

import {equals} from '@jest/expect-utils';
import {ErrorWithStack, isError, isPromise} from 'jest-util';
import {
  any,
  anything,
  arrayContaining,
  arrayNotContaining,
  arrayOf,
  closeTo,
  notArrayOf,
  notCloseTo,
  objectContaining,
  objectNotContaining,
  stringContaining,
  stringMatching,
  stringNotContaining,
  stringNotMatching,
} from './asymmetricMatchers';
import extractExpectedAssertionsErrors from './extractExpectedAssertionsErrors';
import {
  INTERNAL_MATCHER_FLAG,
  TORN_DOWN_MESSAGE,
  addCustomEqualityTesters,
  getCustomEqualityTesters,
  getMatchers,
  getState,
  isTornDown,
  setMatchers,
  setState,
} from './jestMatchersObject';
import {matcherUtils} from './matcherUtils';
import matchers from './matchers';
import spyMatchers from './spyMatchers';
import toThrowMatchers, {
  createMatcher as createThrowMatcher,
} from './toThrowMatchers';
import type {
  Expect,
  ExpectationResult,
  MatcherContext,
  MatcherState,
  MatcherUtils,
  MatchersObject,
  PendingAssertion,
  PromiseMatcherFn,
  RawMatcherFn,
  SyncExpectationResult,
  ThrowingMatcherFn,
} from './types';

export type {Tester, TesterContext} from '@jest/expect-utils';
export {AsymmetricMatcher} from './asymmetricMatchers';
export type {
  AsyncExpectationResult,
  AsymmetricMatchers,
  BaseExpect,
  Expect,
  ExpectationResult,
  Inverse,
  MatcherContext,
  MatcherFunction,
  MatcherFunctionWithContext,
  MatcherState,
  MatcherUtils,
  Matchers,
  SyncExpectationResult,
} from './types';

export class JestAssertionError extends Error {
  matcherResult?: Omit<SyncExpectationResult, 'message'> & {message: string};
}

const createToThrowErrorMatchingSnapshotMatcher = function (
  matcher: RawMatcherFn,
) {
  return function (
    this: MatcherContext,
    received: any,
    testNameOrInlineSnapshot?: string,
  ) {
    return matcher.apply(this, [received, testNameOrInlineSnapshot, true]);
  };
};

const getPromiseMatcher = (name: string, matcher: RawMatcherFn) => {
  if (name === 'toThrow') {
    return createThrowMatcher(name, true);
  }
  if (
    name === 'toThrowErrorMatchingSnapshot' ||
    name === 'toThrowErrorMatchingInlineSnapshot'
  ) {
    return createToThrowErrorMatchingSnapshotMatcher(matcher);
  }

  return null;
};

export const expect: Expect = (actual: any, ...rest: Array<any>) => {
  if (rest.length > 0) {
    throw new Error('Expect takes at most one argument.');
  }

  const allMatchers = getMatchers();
  const expectation: any = {
    not: {},
    rejects: {not: {}},
    resolves: {not: {}},
  };

  // `.resolves` and `.rejects` report a promise that settles the wrong way from
  // here. Primitives are never promises, so skip capturing a stack for them.
  const err =
    typeof actual === 'function' ||
    (actual !== null && typeof actual === 'object')
      ? new JestAssertionError()
      : undefined;

  // `Object.entries` is slow on objects without a prototype, and this runs on every `expect()` call
  // eslint-disable-next-line unicorn/prefer-object-iterable-methods
  for (const name of Object.keys(allMatchers)) {
    const matcher = allMatchers[name];
    const promiseMatcher = getPromiseMatcher(name, matcher) || matcher;
    expectation[name] = makeThrowingMatcher(matcher, false, '', actual);
    expectation.not[name] = makeThrowingMatcher(matcher, true, '', actual);

    expectation.resolves[name] = makeResolveMatcher(
      name,
      promiseMatcher,
      false,
      actual,
      err,
    );
    expectation.resolves.not[name] = makeResolveMatcher(
      name,
      promiseMatcher,
      true,
      actual,
      err,
    );

    expectation.rejects[name] = makeRejectMatcher(
      name,
      promiseMatcher,
      false,
      actual,
      err,
    );
    expectation.rejects.not[name] = makeRejectMatcher(
      name,
      promiseMatcher,
      true,
      actual,
      err,
    );
  }

  return expectation;
};

const getMessage = (message?: () => string) =>
  (message && message()) ||
  matcherUtils.RECEIVED_COLOR('No message was specified for this matcher.');

// `instanceof` misses errors created in another realm, and `isError` misses
// objects that only inherit from `Error.prototype`.
const isErrorLike = (value: unknown): value is Error =>
  isError(value) || value instanceof Error;

// Runs a part of an assertion that waited for a promise. If its test ended, it
// doesn't count for the test that runs now.
const runForAssertion = <T>(
  pending: PendingAssertion | undefined,
  run: () => T,
): T => {
  if (!pending?.abandoned) {
    return run();
  }
  const {
    assertionCalls,
    numPassingAsserts,
    pendingAssertions,
    suppressedErrors,
  } = getState();
  const errors: Array<Error> = [];
  // A custom matcher can make assertions too. They aren't part of the test that
  // runs now either.
  const nestedAssertions: Array<PendingAssertion | undefined> = [];
  setState({pendingAssertions: nestedAssertions, suppressedErrors: errors});
  let result: T;
  try {
    result = run();
  } finally {
    setState({
      assertionCalls,
      numPassingAsserts,
      pendingAssertions,
      suppressedErrors,
    });
    for (const nested of nestedAssertions) {
      if (!nested) {
        continue;
      }
      nested.abandoned = true;
      // The matcher may not wait for it, and no test reports it any more.
      Promise.resolve(nested.promise).catch(() => undefined);
    }
  }
  if (errors.length > 0) {
    // No test reports this error any more, but a retry can await the assertion.
    if (isPromise(result)) {
      // An async matcher that is still running, and can fail with its own error.
      return result.then(() => {
        throw errors[0];
      }) as T;
    }
    throw errors[0];
  }
  return result;
};

// Runs an assertion that waits for a promise. The test that made the assertion
// fails if it ends before the assertion does.
const waitForPromise = (
  promise: Promise<any>,
  error: JestAssertionError,
  onResolved: (value: any, pending?: PendingAssertion) => unknown,
  onRejected: (error: any, pending?: PendingAssertion) => unknown,
) => {
  const {pendingAssertions} = getState();
  if (!pendingAssertions) {
    return promise.then(
      value => onResolved(value),
      error_ => onRejected(error_),
    );
  }

  const pending: PendingAssertion = {error};
  const index = pendingAssertions.length;
  const finish = () => {
    pendingAssertions[index] = undefined;
  };
  const finishAfter = (handler: typeof onResolved) => (value: any) => {
    let result: unknown;
    try {
      result = runForAssertion(pending, () => handler(value, pending));
    } catch (error_) {
      finish();
      throw error_;
    }
    if (!isPromise(result)) {
      finish();
      return result;
    }
    // An async matcher after `.resolves` or `.rejects` is still running.
    return result.then(
      value => {
        finish();
        return value;
      },
      error_ => {
        finish();
        throw error_;
      },
    );
  };

  // Not `push`, since a test can mock the methods of built-ins.
  pendingAssertions[index] = pending;
  try {
    pending.promise = promise.then(
      finishAfter(onResolved),
      finishAfter(onRejected),
    );
  } catch (error_) {
    // Only an unusual promise throws here.
    finish();
    throw error_;
  }
  return pending.promise;
};

const makeResolveMatcher =
  (
    matcherName: string,
    matcher: RawMatcherFn,
    isNot: boolean,
    actual: Promise<any> | (() => Promise<any>),
    outerErr: JestAssertionError | undefined,
  ): PromiseMatcherFn =>
  (...args) => {
    const options = {
      isNot,
      promise: 'resolves',
    };

    const actualWrapper: Promise<any> =
      typeof actual === 'function' ? actual() : actual;

    if (!outerErr || !isPromise(actualWrapper)) {
      throw new JestAssertionError(
        matcherUtils.matcherErrorMessage(
          matcherUtils.matcherHint(matcherName, undefined, '', options),
          `${matcherUtils.RECEIVED_COLOR(
            'received',
          )} value must be a promise or a function returning a promise`,
          matcherUtils.printWithType(
            'Received',
            actual,
            matcherUtils.printReceived,
          ),
        ),
      );
    }

    const innerErr = new JestAssertionError();

    return waitForPromise(
      actualWrapper,
      outerErr,
      (result, pending) =>
        makeThrowingMatcher(
          matcher,
          isNot,
          'resolves',
          result,
          innerErr,
          pending,
        ).apply(null, args),
      error => {
        outerErr.message =
          `${matcherUtils.matcherHint(
            matcherName,
            undefined,
            '',
            options,
          )}\n\n` +
          'Received promise rejected instead of resolved\n' +
          `Rejected to value: ${matcherUtils.printReceived(error)}`;
        if (isErrorLike(error)) {
          outerErr.cause = error;
        }
        throw outerErr;
      },
    );
  };

const makeRejectMatcher =
  (
    matcherName: string,
    matcher: RawMatcherFn,
    isNot: boolean,
    actual: Promise<any> | (() => Promise<any>),
    outerErr: JestAssertionError | undefined,
  ): PromiseMatcherFn =>
  (...args) => {
    const options = {
      isNot,
      promise: 'rejects',
    };

    const actualWrapper: Promise<any> =
      typeof actual === 'function' ? actual() : actual;

    if (!outerErr || !isPromise(actualWrapper)) {
      throw new JestAssertionError(
        matcherUtils.matcherErrorMessage(
          matcherUtils.matcherHint(matcherName, undefined, '', options),
          `${matcherUtils.RECEIVED_COLOR(
            'received',
          )} value must be a promise or a function returning a promise`,
          matcherUtils.printWithType(
            'Received',
            actual,
            matcherUtils.printReceived,
          ),
        ),
      );
    }

    const innerErr = new JestAssertionError();

    return waitForPromise(
      actualWrapper,
      outerErr,
      result => {
        outerErr.message =
          `${matcherUtils.matcherHint(
            matcherName,
            undefined,
            '',
            options,
          )}\n\n` +
          'Received promise resolved instead of rejected\n' +
          `Resolved to value: ${matcherUtils.printReceived(result)}`;
        if (isErrorLike(result)) {
          outerErr.cause = result;
        }
        throw outerErr;
      },
      (error, pending) =>
        makeThrowingMatcher(
          matcher,
          isNot,
          'rejects',
          error,
          innerErr,
          pending,
        ).apply(null, args),
    );
  };

// Once a promise settles, the stack has none of the user's code. The error that
// was created earlier does.
const throwIfTornDown = (earlierError: JestAssertionError | undefined) => {
  if (!earlierError || !isTornDown()) {
    return;
  }
  earlierError.message = TORN_DOWN_MESSAGE;
  throw earlierError;
};

const makeThrowingMatcher = (
  matcher: RawMatcherFn,
  isNot: boolean,
  promise: string,
  actual: any,
  err?: JestAssertionError,
  promiseAssertion?: PendingAssertion,
): ThrowingMatcherFn =>
  function throwingMatcher(...args): any {
    throwIfTornDown(err);

    let throws = true;

    const matcherUtilsThing: MatcherUtils = {
      customTesters: getCustomEqualityTesters(),
      // When throws is disabled, the matcher will not throw errors during test
      // execution but instead add them to the global matcher state. If a
      // matcher throws, test execution is normally stopped immediately. The
      // snapshot matcher uses it because we want to log all snapshot
      // failures in a test.
      dontThrow: () => (throws = false),
      equals,
      utils: matcherUtils,
    };

    const matcherContext: MatcherContext = {
      ...getState<MatcherState>(),
      ...matcherUtilsThing,
      error: err,
      isNot,
      promise,
    };

    const processResult = (
      result: SyncExpectationResult,
      asyncError?: JestAssertionError,
    ) => {
      _validateResult(result);

      getState().assertionCalls++;

      if ((isNot && result.pass) || (!isNot && !result.pass)) {
        // XOR
        const message = getMessage(result.message);
        let error;

        if (err) {
          error = err;
          error.message = message;
        } else if (asyncError) {
          error = asyncError;
          error.message = message;
        } else {
          error = new JestAssertionError(message);

          // Try to remove this function from the stack trace frame.
          // Guard for some environments (browsers) that do not support this feature.
          if (Error.captureStackTrace) {
            Error.captureStackTrace(error, throwingMatcher);
          }
        }
        // Passing the result of the matcher with the error so that a custom
        // reporter could access the actual and expected objects of the result
        // for example in order to display a custom visual diff
        error.matcherResult = {...result, message};

        if (throws) {
          throw error;
        }
        getState().suppressedErrors.push(error);
      } else {
        getState().numPassingAsserts++;
      }
    };

    const handleError = (error: Error) => {
      if (
        matcher[INTERNAL_MATCHER_FLAG] === true &&
        !(error instanceof JestAssertionError) &&
        error.name !== 'PrettyFormatPluginError' &&
        // Guard for some environments (browsers) that do not support this feature.
        Error.captureStackTrace
      ) {
        // Try to remove this and deeper functions from the stack trace frame.
        Error.captureStackTrace(error, throwingMatcher);
      }
      throw error;
    };

    try {
      const potentialResult: ExpectationResult =
        matcher[INTERNAL_MATCHER_FLAG] === true
          ? matcher.call(matcherContext, actual, ...args)
          : // It's a trap specifically for inline snapshot to capture this name
            // in the stack trace, so that it can correctly get the custom matcher
            // function call.
            (function __EXTERNAL_MATCHER_TRAP__() {
              return matcher.call(matcherContext, actual, ...args);
            })();

      if (isPromise(potentialResult)) {
        const asyncError = new JestAssertionError();
        if (Error.captureStackTrace) {
          Error.captureStackTrace(asyncError, throwingMatcher);
        }

        const onResult = (aResult: SyncExpectationResult) => {
          try {
            // After `.resolves` or `.rejects`, only `err` has the user's code.
            throwIfTornDown(err ?? asyncError);
            return processResult(aResult, asyncError);
          } catch (error: any) {
            return handleError(error);
          }
        };
        // With `err`, this is part of a `.resolves` or `.rejects` assertion.
        return err
          ? potentialResult.then(
              aResult =>
                runForAssertion(promiseAssertion, () => onResult(aResult)),
              handleError,
            )
          : waitForPromise(potentialResult, asyncError, onResult, handleError);
      }
      return processResult(potentialResult);
    } catch (error: any) {
      return handleError(error);
    }
  };

expect.extend = (matchers: MatchersObject) =>
  setMatchers(matchers, false, expect);

expect.addEqualityTesters = customTesters =>
  addCustomEqualityTesters(customTesters);

expect.anything = anything;
expect.any = any;

expect.not = {
  arrayContaining: arrayNotContaining,
  arrayOf: notArrayOf,
  closeTo: notCloseTo,
  objectContaining: objectNotContaining,
  stringContaining: stringNotContaining,
  stringMatching: stringNotMatching,
};

expect.arrayContaining = arrayContaining;
expect.arrayOf = arrayOf;
expect.closeTo = closeTo;
expect.objectContaining = objectContaining;
expect.stringContaining = stringContaining;
expect.stringMatching = stringMatching;

const _validateResult = (result: any) => {
  if (
    typeof result !== 'object' ||
    typeof result.pass !== 'boolean' ||
    (result.message &&
      typeof result.message !== 'string' &&
      typeof result.message !== 'function')
  ) {
    throw new Error(
      'Unexpected return from a matcher function.\n' +
        'Matcher functions should ' +
        'return an object in the following format:\n' +
        '  {message?: string | function, pass: boolean}\n' +
        `'${matcherUtils.stringify(result)}' was returned`,
    );
  }
};

function assertions(expected: number): void {
  const error = new ErrorWithStack(undefined, assertions);

  if (!Number.isSafeInteger(expected) || expected < 0) {
    error.message = matcherUtils.matcherErrorMessage(
      matcherUtils.matcherHint('.assertions', 'expect', 'expected', {
        isDirectExpectCall: true,
      }),
      `${matcherUtils.EXPECTED_COLOR(
        'expected',
      )} value must be a non-negative integer`,
      matcherUtils.printWithType(
        'Expected',
        expected,
        matcherUtils.printExpected,
      ),
    );
    throw error;
  }

  setState({
    expectedAssertionsNumber: expected,
    expectedAssertionsNumberError: error,
  });
}
function hasAssertions(...args: Array<unknown>): void {
  const error = new ErrorWithStack(undefined, hasAssertions);

  matcherUtils.ensureNoExpected(args[0], '.hasAssertions');
  setState({
    isExpectingAssertions: true,
    isExpectingAssertionsError: error,
  });
}

// add default jest matchers
setMatchers(matchers, true, expect);
setMatchers(spyMatchers, true, expect);
setMatchers(toThrowMatchers, true, expect);

expect.assertions = assertions;
expect.hasAssertions = hasAssertions;
expect.getState = getState;
expect.setState = setState;
expect.extractExpectedAssertionsErrors = extractExpectedAssertionsErrors;

export default expect;
