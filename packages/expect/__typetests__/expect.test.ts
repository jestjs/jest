/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {describe, expect, test} from 'tstyche';
import type {EqualsFunction} from '@jest/expect-utils';
import {
  type MatcherContext,
  type MatcherFunction,
  type MatcherFunctionWithContext,
  type Matchers,
  type SyncExpectationResult,
  type Tester,
  type TesterContext,
  expect as jestExpect,
} from 'expect';
import type * as jestMatcherUtils from 'jest-matcher-utils';

declare module 'expect' {
  interface AsymmetricMatchers {
    toBeWithinRange(floor: number, ceiling: number): void;
  }
  interface Matchers<R> {
    toBeWithinRange(floor: number, ceiling: number): void;
  }
}

describe('Matchers', () => {
  test('requires between 1 and 2 type arguments', () => {
    expect<Matchers<void, string>>().type.not.toRaiseError();
    expect<Matchers<void>>().type.not.toRaiseError();

    expect<Matchers>().type.toRaiseError(
      'requires between 1 and 2 type arguments',
    );
  });
});

describe('Expect', () => {
  test('.addEqualityTesters()', () => {
    const tester1: Tester = function (a, b, customTesters) {
      expect(a).type.toBe<any>();
      expect(b).type.toBe<any>();
      expect(customTesters).type.toBe<Array<Tester>>();
      expect(this).type.toBe<TesterContext>();
      expect(this.equals).type.toBe<EqualsFunction>();

      return undefined;
    };

    expect(
      jestExpect.addEqualityTesters([
        tester1,

        (a, b, customTesters) => {
          expect(a).type.toBe<any>();
          expect(b).type.toBe<any>();
          expect(customTesters).type.toBe<Array<Tester>>();
          expect(this).type.toBe<undefined>();

          return true;
        },

        function anotherTester(a, b, customTesters) {
          expect(a).type.toBe<any>();
          expect(b).type.toBe<any>();
          expect(customTesters).type.toBe<Array<Tester>>();
          expect(this).type.toBe<TesterContext>();
          expect(this.equals).type.toBe<EqualsFunction>();

          return undefined;
        },
      ]),
    ).type.toBe<void>();
  });

  test('.extend()', () => {
    type MatcherUtils = typeof jestMatcherUtils & {
      iterableEquality: Tester;
      subsetEquality: Tester;
    };

    expect(
      jestExpect.extend({
        // TODO `actual` should be allowed to have only `unknown` type
        toBeWithinRange(actual: number, floor: number, ceiling: number) {
          expect(this.assertionCalls).type.toBe<number>();
          expect(this.currentTestName).type.toBe<string | undefined>();
          expect(this.customTesters).type.toBe<Array<Tester>>();
          expect(this.dontThrow).type.toBe<() => void>();
          expect(this.error).type.toBe<Error | undefined>();
          expect(this.equals).type.toBe<EqualsFunction>();
          expect(this.expand).type.toBe<boolean | undefined>();
          expect(this.expectedAssertionsNumber).type.toBe<number | null>();
          expect(this.expectedAssertionsNumberError).type.toBe<
            Error | undefined
          >();
          expect(this.isExpectingAssertions).type.toBe<boolean>();
          expect(this.isExpectingAssertionsError).type.toBe<
            Error | undefined
          >();
          expect(this.isNot).type.toBe<boolean | undefined>();
          expect(this.numPassingAsserts).type.toBe<number>();
          expect(this.promise).type.toBe<string | undefined>();
          expect(this.suppressedErrors).type.toBe<Array<Error>>();
          expect(this.testPath).type.toBe<string | undefined>();
          expect(this.utils).type.toBe<MatcherUtils>();

          const pass = actual >= floor && actual <= ceiling;
          if (pass) {
            return {
              message: () =>
                `expected ${actual} not to be within range ${floor} - ${ceiling}`,
              pass: true,
            };
          }
          return {
            message: () =>
              `expected ${actual} to be within range ${floor} - ${ceiling}`,
            pass: false,
          };
        },
      }),
    ).type.toBe<void>();

    expect(jestExpect(100).toBeWithinRange(90, 110)).type.toBe<void>();
    expect(jestExpect(101).not.toBeWithinRange(0, 100)).type.toBe<void>();

    expect(
      jestExpect({apples: 6, bananas: 3}).toEqual({
        apples: jestExpect.toBeWithinRange(1, 10),
        bananas: jestExpect.not.toBeWithinRange(11, 20),
      }),
    ).type.toBe<void>();
  });

  test('does not define the `.toMatchSnapshot()` matcher', () => {
    expect(jestExpect(null)).type.not.toHaveProperty('toMatchSnapshot');
  });
});

describe('MatcherFunction', () => {
  test('allows interfaces with custom result metadata', () => {
    interface ImageMatcherResult {
      diffPath: string;
      message(): string;
      pass: boolean;
    }

    const result: ImageMatcherResult = {
      diffPath: 'image-diff.png',
      message: () => 'images differ',
      pass: false,
    };

    const expectationResult: SyncExpectationResult = result;
    const matcher: MatcherFunction = (): ImageMatcherResult => result;

    expect(expectationResult).type.toBe<SyncExpectationResult>();
    expect(matcher).type.toBe<MatcherFunction>();
  });

  test('models typings of a matcher function', () => {
    type ToBeWithinRange = (
      this: MatcherContext,
      actual: unknown,
      floor: number,
      ceiling: number,
    ) => any;

    const toBeWithinRange: MatcherFunction<[floor: number, ceiling: number]> = (
      actual: unknown,
      floor: unknown,
      ceiling: unknown,
    ) => {
      return {
        message: () => `actual ${actual}; range ${floor}-${ceiling}`,
        pass: true,
      };
    };

    expect<ToBeWithinRange>().type.toBeAssignableFrom(toBeWithinRange);
  });

  test('requires the `actual` argument to be of type `unknown`', () => {
    const actualMustBeUnknown = (actual: string) => {
      return {
        message: () => `result: ${actual}`,
        pass: actual === 'result',
      };
    };

    expect<MatcherFunction>().type.not.toBeAssignableFrom(actualMustBeUnknown);
  });

  test('allows omitting the `expected` argument', () => {
    type AllowOmittingExpected = (this: MatcherContext, actual: unknown) => any;

    const allowOmittingExpected: MatcherFunction = (
      actual: unknown,
      ...expected: Array<unknown>
    ) => {
      if (expected.length > 0) {
        throw new Error('This matcher does not take any expected argument.');
      }

      return {
        message: () => `actual ${actual}`,
        pass: true,
      };
    };

    expect<AllowOmittingExpected>().type.toBeAssignableFrom(
      allowOmittingExpected,
    );
  });

  test('the `message` property is required in the return type', () => {
    const lacksMessage = (actual: unknown) => {
      return {
        pass: actual === 'result',
      };
    };

    expect<MatcherFunction>().type.not.toBeAssignableFrom(lacksMessage);
  });

  test('the `pass` property is required in the return type', () => {
    const lacksPass = (actual: unknown) => {
      return {
        message: () => `result: ${actual}`,
      };
    };

    expect<MatcherFunction>().type.not.toBeAssignableFrom(lacksPass);
  });

  test('context is defined inside a matcher function', () => {
    const toHaveContext: MatcherFunction = function (
      actual: unknown,
      ...expected: Array<unknown>
    ) {
      expect(this).type.toBe<MatcherContext>();

      if (expected.length > 0) {
        throw new Error('This matcher does not take any expected argument.');
      }

      return {
        message: () => `result: ${actual}`,
        pass: actual === 'result',
      };
    };

    expect<MatcherFunction>().type.toBeAssignableFrom(toHaveContext);
  });

  test('context can be customized', () => {
    interface CustomContext extends MatcherContext {
      customMethod(): void;
    }

    const customContext: MatcherFunctionWithContext<CustomContext> = function (
      actual: unknown,
      ...expected: Array<unknown>
    ) {
      expect(this).type.toBe<CustomContext>();
      expect(this.customMethod()).type.toBe<void>();

      if (expected.length > 0) {
        throw new Error('This matcher does not take any expected argument.');
      }

      return {
        message: () => `result: ${actual}`,
        pass: actual === 'result',
      };
    };

    expect<MatcherFunctionWithContext<CustomContext>>().type.toBeAssignableFrom(
      customContext,
    );
  });

  test('context and type of `expected` can be customized', () => {
    interface CustomContext extends MatcherContext {
      customMethod(): void;
    }

    type CustomStateAndExpected = (
      this: CustomContext,
      actual: unknown,
      count: number,
    ) => any;

    const customContextAndExpected: MatcherFunctionWithContext<
      CustomContext,
      [count: number]
    > = function (actual: unknown, count: unknown) {
      expect(this).type.toBe<CustomContext>();
      expect(this.customMethod()).type.toBe<void>();

      return {
        message: () => `count: ${count}`,
        pass: actual === count,
      };
    };

    expect<CustomStateAndExpected>().type.toBeAssignableFrom(
      customContextAndExpected,
    );
  });
});
