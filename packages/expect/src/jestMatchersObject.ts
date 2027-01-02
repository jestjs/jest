/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 */

import type {Tester} from '@jest/expect-utils';
import {getType} from '@jest/get-type';
import {isPromise} from 'jest-util';
import {AsymmetricMatcher} from './asymmetricMatchers';
import type {
  Expect,
  MatcherState,
  MatchersObject,
  SyncExpectationResult,
} from './types';

// Global matchers object holds the list of available matchers and
// the state, that can hold matcher specific values that change over time.
const JEST_MATCHERS_OBJECT = Symbol.for('$$jest-matchers-object');

// Notes a built-in/internal Jest matcher.
// Jest may override the stack trace of Errors thrown by internal matchers.
export const INTERNAL_MATCHER_FLAG = Symbol.for('$$jest-internal-matcher');

if (!Object.prototype.hasOwnProperty.call(globalThis, JEST_MATCHERS_OBJECT)) {
  const defaultState: MatcherState = {
    assertionCalls: 0,
    expectedAssertionsNumber: null,
    isExpectingAssertions: false,
    numPassingAsserts: 0,
    suppressedErrors: [], // errors that are not thrown immediately.
  };
  Object.defineProperty(globalThis, JEST_MATCHERS_OBJECT, {
    value: {
      customEqualityTesters: [],
      matchers: Object.create(null),
      state: defaultState,
    },
  });
}

export const TORN_DOWN_MESSAGE =
  'You are trying to use `expect` after the Jest environment has been torn down. Make sure that the test awaits everything it starts, including assertions with `.resolves` or `.rejects`.';

// Jest deletes the contents of the matchers object when the test file ends.
export const isTornDown = (): boolean =>
  (globalThis as any)[JEST_MATCHERS_OBJECT].state === undefined;

export const getState = <
  State extends MatcherState = MatcherState,
>(): State => {
  const state: MatcherState | undefined = (globalThis as any)[
    JEST_MATCHERS_OBJECT
  ].state;
  if (state === undefined) {
    throw new ReferenceError(TORN_DOWN_MESSAGE);
  }
  return (state.currentConcurrentTestState?.() ?? state) as State;
};

export const setState = <State extends MatcherState = MatcherState>(
  state: Partial<State>,
): void => {
  Object.assign(getState<State>(), state);
};

export const getMatchers = (): MatchersObject => {
  const matchers: MatchersObject | undefined = (globalThis as any)[
    JEST_MATCHERS_OBJECT
  ].matchers;
  if (matchers === undefined) {
    throw new ReferenceError(TORN_DOWN_MESSAGE);
  }
  return matchers;
};

// Not a field: copies of a matcher must work too, and a field would be printed or compared
const lastFailures = new WeakMap<
  object,
  {message?: SyncExpectationResult['message']; other: unknown}
>();

export const setMatchers = (
  matchers: MatchersObject,
  isInternal: boolean,
  expect: Expect,
): void => {
  const registeredMatchers = getMatchers();

  for (const [key, matcher] of Object.entries(matchers)) {
    if (typeof matcher !== 'function') {
      throw new TypeError(
        `expect.extend: \`${key}\` is not a valid matcher. Must be a function, is "${getType(
          matcher,
        )}"`,
      );
    }

    Object.defineProperty(matcher, INTERNAL_MATCHER_FLAG, {
      value: isInternal,
    });

    if (isInternal) {
      continue;
    }

    // expect is defined

    class CustomMatcher extends AsymmetricMatcher<
      [unknown, ...Array<unknown>]
    > {
      constructor(inverse = false, ...sample: [unknown, ...Array<unknown>]) {
        super(sample, inverse);
      }

      asymmetricMatch(other: unknown) {
        const result = matcher.call(
          this.getMatcherContext(),
          other,
          ...this.sample,
        );
        // The comparison does not wait for an async matcher, so it has no result to use
        const {message, pass} = isPromise(result)
          ? {message: undefined, pass: false}
          : result;
        const matches = this.inverse ? !pass : pass;

        if (matches) {
          lastFailures.delete(this);
        } else {
          lastFailures.set(this, {message, other});
        }

        return matches;
      }

      override getMismatchMessage(other: unknown): string | undefined {
        // Use the result of the failed match, to not run the matcher again
        let failure = lastFailures.get(this);
        if (!failure || !Object.is(failure.other, other)) {
          if (this.asymmetricMatch(other)) {
            return undefined;
          }
          failure = lastFailures.get(this);
        }
        lastFailures.delete(this);

        const message = failure?.message;
        return typeof message === 'function' ? message() : undefined;
      }

      toString() {
        return `${this.inverse ? 'not.' : ''}${key}`;
      }

      override getExpectedType() {
        return 'any';
      }

      override toAsymmetricMatcher() {
        return `${this.toString()}<${this.sample.map(String).join(', ')}>`;
      }
    }

    Object.defineProperty(expect, key, {
      configurable: true,
      enumerable: true,
      value: (...sample: [unknown, ...Array<unknown>]) =>
        new CustomMatcher(false, ...sample),
      writable: true,
    });
    Object.defineProperty(expect.not, key, {
      configurable: true,
      enumerable: true,
      value: (...sample: [unknown, ...Array<unknown>]) =>
        new CustomMatcher(true, ...sample),
      writable: true,
    });
  }

  Object.assign(registeredMatchers, matchers);
};

export const getCustomEqualityTesters = (): Array<Tester> => {
  const testers: Array<Tester> | undefined = (globalThis as any)[
    JEST_MATCHERS_OBJECT
  ].customEqualityTesters;
  if (testers === undefined) {
    throw new ReferenceError(TORN_DOWN_MESSAGE);
  }
  return testers;
};

export const addCustomEqualityTesters = (newTesters: Array<Tester>): void => {
  if (!Array.isArray(newTesters)) {
    throw new TypeError(
      `expect.customEqualityTesters: Must be set to an array of Testers. Was given "${getType(
        newTesters,
      )}"`,
    );
  }

  getCustomEqualityTesters().push(...newTesters);
};
