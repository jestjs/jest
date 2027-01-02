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

// Returns a function that goes through the current matchers. It keeps them, since
// `expect.extend` can replace one before a modifier is used. This runs on every
// `expect()` call, where a copy of the object or a list of entries is slower.
const createMatcherLoop = () => {
  const allMatchers = getMatchers();
  const names = Object.keys(allMatchers);
  const matchers: Array<RawMatcherFn> = [];
  let count = 0;
  for (const name of names) {
    // Not `push`, since a test can check the calls of a spy on it.
    matchers[count++] = allMatchers[name];
  }

  return (callback: (name: string, matcher: RawMatcherFn) => void) => {
    let i = 0;
    for (const name of names) {
      callback(name, matchers[i++]);
    }
  };
};

export const expect: Expect = (actual: any, ...rest: Array<any>) => {
  if (rest.length > 0) {
    throw new Error('Expect takes at most one argument.');
  }

  // `.resolves` and `.rejects` report a promise that settles the wrong way from
  // here. Primitives are never promises, so skip capturing a stack for them.
  const err =
    typeof actual === 'function' ||
    (actual !== null && typeof actual === 'object')
      ? new JestAssertionError()
      : undefined;

  const forEachMatcher = createMatcherLoop();

  const createPromiseMatchers = (makeMatcher: typeof makeResolveMatcher) =>
    // With its own `not`, since a test can add one to `Object.prototype`.
    createLazily({not: undefined}, matchers => {
      matchers.not = {};
      forEachMatcher((name, matcher) => {
        const promiseMatcher = getPromiseMatcher(name, matcher) || matcher;
        matchers[name] = makeMatcher(name, promiseMatcher, false, actual, err);
        matchers.not[name] = makeMatcher(
          name,
          promiseMatcher,
          true,
          actual,
          err,
        );
      });
    });

  const expectation: any = {
    not: createLazily({}, matchers => {
      forEachMatcher((name, matcher) => {
        matchers[name] = makeThrowingMatcher(matcher, true, '', actual);
      });
    }),
    rejects: createPromiseMatchers(makeRejectMatcher),
    resolves: createPromiseMatchers(makeResolveMatcher),
  };

  forEachMatcher((name, matcher) => {
    expectation[name] = makeThrowingMatcher(matcher, false, '', actual);
  });

  return expectation;
};

// The handler of a proxy that fills its target when something first uses it.
// Looking up a trap fills the target. There is never a trap to return, so the
// target itself then handles the operation, like without a proxy.
class LazyHandler {
  private _fill: ((target: any) => void) | undefined;
  private readonly _target: object;

  constructor(target: object, fill: (target: any) => void) {
    this._target = target;
    this._fill = fill;
  }

  private _fillOnce(): undefined {
    const fill = this._fill;
    this._fill = undefined;
    fill?.(this._target);
  }

  get defineProperty() {
    return this._fillOnce();
  }
  get deleteProperty() {
    return this._fillOnce();
  }
  get get() {
    return this._fillOnce();
  }
  get getOwnPropertyDescriptor() {
    return this._fillOnce();
  }
  get has() {
    return this._fillOnce();
  }
  get ownKeys() {
    return this._fillOnce();
  }
  get preventExtensions() {
    return this._fillOnce();
  }
  get setPrototypeOf() {
    return this._fillOnce();
  }
}

// Otherwise a property that a test adds to `Object.prototype` could be a trap.
Object.setPrototypeOf(LazyHandler.prototype, null);

// Kept, since a test can replace the global. A setup file that runs before this
// module loads can too. Unlike mocks and polyfills, the native one has no
// `prototype`. Neither do arrow functions, but those can't be constructed.
const getNativeProxy = (): ProxyConstructor | undefined => {
  const {Proxy} = globalThis as {
    Proxy: ProxyConstructor & {prototype?: unknown};
  };
  try {
    return Proxy.prototype === undefined && new Proxy({}, {})
      ? Proxy
      : undefined;
  } catch {
    return undefined;
  }
};
const NativeProxy = getNativeProxy();

// `expect()` creates every matcher on each call, but few calls use a modifier,
// so the matchers of the modifiers are only created on first use. A getter for
// each modifier would not work as well: one that all expectations share can't
// find its expectation behind a proxy, and one per expectation gives each its
// own hidden class in V8, which uses a lot of memory.
const createLazily = (target: object, fill: (target: any) => void) => {
  if (NativeProxy) {
    return new NativeProxy(target, new LazyHandler(target, fill));
  }
  fill(target);
  return target;
};

const getMessage = (message?: () => string) =>
  (message && message()) ||
  matcherUtils.RECEIVED_COLOR('No message was specified for this matcher.');

// `instanceof` misses errors created in another realm, and `isError` misses
// objects that only inherit from `Error.prototype`.
const isErrorLike = (value: unknown): value is Error =>
  isError(value) || value instanceof Error;

// How many assertions have waited for a promise so far.
let numWaitingAssertions = 0;

// Runs an assertion that waits for a promise. A test runner can report it if
// its test ends first.
const waitForPromise = (
  promise: Promise<any>,
  error: JestAssertionError,
  onResolved: (value: any) => unknown,
  onRejected: (error: any) => unknown,
  firstNestedId = numWaitingAssertions,
) => {
  const pendingAssertions = getState().currentPendingAssertions?.();
  if (!pendingAssertions) {
    return promise.then(onResolved, onRejected);
  }

  const pending: PendingAssertion = {
    error,
    firstNestedId,
    id: numWaitingAssertions++,
  };
  const index = pendingAssertions.length;
  const finish = () => {
    pendingAssertions[index] = undefined;
  };
  const fail = (thrown: unknown): never => {
    finish();
    if (!pending.error) {
      // The stack was read for a report, before the error had this message.
      const {message, stack} = error;
      error.stack = stack?.replace(
        /^Error:?\s*\n/,
        () => `Error: ${message}\n`,
      );
    }
    throw thrown;
  };
  const finishAfter = (handler: (value: any) => unknown) => (value: any) => {
    let result: unknown;
    try {
      result = handler(value);
    } catch (error_) {
      return fail(error_);
    }
    if (!isPromise(result)) {
      finish();
      return result;
    }
    // An async matcher after `.resolves` or `.rejects` is still running.
    return result.then(value => {
      finish();
      return value;
    }, fail);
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
      result =>
        makeThrowingMatcher(matcher, isNot, 'resolves', result, innerErr).apply(
          null,
          args,
        ),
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
      error =>
        makeThrowingMatcher(matcher, isNot, 'rejects', error, innerErr).apply(
          null,
          args,
        ),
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
      const firstNestedId = numWaitingAssertions;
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
          ? potentialResult.then(onResult, handleError)
          : waitForPromise(
              potentialResult,
              asyncError,
              onResult,
              handleError,
              firstNestedId,
            );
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
