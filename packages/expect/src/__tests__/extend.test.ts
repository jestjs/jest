/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 */

import {equals, iterableEquality, subsetEquality} from '@jest/expect-utils';
import {alignedAnsiStyleSerializer} from '@jest/test-utils';
import * as matcherUtils from 'jest-matcher-utils';
import jestExpect, {AsymmetricMatcher} from '../';
import matchers from '../matchers';

expect.addSnapshotSerializer(alignedAnsiStyleSerializer);

jestExpect.extend({
  toBeDivisibleBy(actual: number, expected: number) {
    const pass = actual % expected === 0;
    const message: () => string = pass
      ? () =>
          `expected ${this.utils.printReceived(
            actual,
          )} not to be divisible by ${expected}`
      : () =>
          `expected ${this.utils.printReceived(
            actual,
          )} to be divisible by ${expected}`;

    return {message, pass};
  },
  toBeSymbol(actual: symbol, expected: symbol) {
    const pass = actual === expected;
    const message = () =>
      `expected ${actual.toString()} to be Symbol ${expected.toString()}`;

    return {message, pass};
  },
  toBeWithinRange(actual: number, floor: number, ceiling: number) {
    const pass = actual >= floor && actual <= ceiling;
    const message = pass
      ? () =>
          `expected ${this.utils.printReceived(
            actual,
          )} not to be within range ${floor} - ${ceiling}`
      : () =>
          `expected ${this.utils.printReceived(
            actual,
          )} to be within range ${floor} - ${ceiling}`;

    return {message, pass};
  },
});

declare module '../types' {
  interface AsymmetricMatchers {
    toBeDivisibleBy(expected: number): void;
    toBeSymbol(expected: symbol): void;
    toBeWithinRange(floor: number, ceiling: number): void;
    toBeMultiLine(): void;
    toHaveAMessageThatThrows(): void;
    toHaveAnEmptyMessage(): void;
    toBeResolvedLater(): void;
    toBeMoreThan(expected: unknown): void;
    toBeRich(): void;
    toCountAsyncCalls(): void;
    toCountCalls(): void;
  }
  interface Matchers<R> {
    toBeDivisibleBy(expected: number): R;
    toBeSymbol(expected: symbol): R;
    toBeWithinRange(floor: number, ceiling: number): R;

    shouldNotError(): R;
    toFailWithoutMessage(): R;
    toBeOne(): R;
    toAllowOverridingExistingMatcher(): R;
    toContainWithCustomUtils(expected: unknown): R;
  }
}

it('is available globally when matcher is unary', () => {
  jestExpect(15).toBeDivisibleBy(5);
  jestExpect(15).toBeDivisibleBy(3);
  jestExpect(15).not.toBeDivisibleBy(6);

  expect(() =>
    jestExpect(15).toBeDivisibleBy(2),
  ).toThrowErrorMatchingSnapshot();
});

it('is available globally when matcher is variadic', () => {
  jestExpect(15).toBeWithinRange(10, 20);
  jestExpect(15).not.toBeWithinRange(6, 10);

  expect(() =>
    jestExpect(15).toBeWithinRange(1, 3),
  ).toThrowErrorMatchingSnapshot();
});

it('exposes matcherUtils in context', () => {
  jestExpect.extend({
    shouldNotError(_actual: unknown) {
      const pass: boolean = this.equals(
        this.utils,
        Object.assign(matcherUtils, {
          iterableEquality,
          subsetEquality,
        }),
      );
      const message = pass
        ? () => 'expected this.utils to be defined in an extend call'
        : () => 'expected this.utils not to be defined in an extend call';

      return {message, pass};
    },
  });

  jestExpect('test').shouldNotError();
});

it('built-in matchers print with the utils of the context they are called with', () => {
  jestExpect.extend({
    toContainWithCustomUtils(actual: unknown, expected: unknown) {
      const utils = {
        ...this.utils,
        printExpected: (value: unknown) => `custom expected ${value}`,
        stringify: (value: unknown) => `custom item ${value}`,
      };

      return matchers.toContain.call({...this, utils}, actual, expected);
    },
  });

  const assertion = () => jestExpect([1, 2]).not.toContainWithCustomUtils(2);

  expect(assertion).toThrow('custom expected 2');
  expect(assertion).toThrow('custom item 1');
});

it('is ok if there is no message specified', () => {
  jestExpect.extend({
    toFailWithoutMessage(_expected: unknown) {
      return {message: () => '', pass: false};
    },
  });

  expect(() =>
    jestExpect(true).toFailWithoutMessage(),
  ).toThrowErrorMatchingSnapshot();
});

it('exposes an equality function to custom matchers', () => {
  // jestExpect and expect share the same global state
  expect.assertions(3);
  jestExpect.extend({
    toBeOne(_expected: unknown) {
      expect(this.equals).toBe(equals);
      return {message: () => '', pass: !!this.equals(1, 1)};
    },
  });

  expect(() => jestExpect('test').toBeOne()).not.toThrow();
});

it('defines asymmetric unary matchers', () => {
  expect(() =>
    jestExpect({value: 2}).toEqual({value: jestExpect.toBeDivisibleBy(2)}),
  ).not.toThrow();
  expect(() =>
    jestExpect({value: 3}).toEqual({value: jestExpect.toBeDivisibleBy(2)}),
  ).toThrowErrorMatchingSnapshot();
});

it('defines asymmetric unary matchers that can be prefixed by not', () => {
  expect(() =>
    jestExpect({value: 2}).toEqual({value: jestExpect.not.toBeDivisibleBy(2)}),
  ).toThrowErrorMatchingSnapshot();
  expect(() =>
    jestExpect({value: 3}).toEqual({value: jestExpect.not.toBeDivisibleBy(2)}),
  ).not.toThrow();
});

it('defines asymmetric variadic matchers', () => {
  expect(() =>
    jestExpect({value: 2}).toEqual({value: jestExpect.toBeWithinRange(1, 3)}),
  ).not.toThrow();
  expect(() =>
    jestExpect({value: 3}).toEqual({value: jestExpect.toBeWithinRange(4, 11)}),
  ).toThrowErrorMatchingSnapshot();
});

it('defines asymmetric variadic matchers that can be prefixed by not', () => {
  expect(() =>
    jestExpect({value: 2}).toEqual({
      value: jestExpect.not.toBeWithinRange(1, 3),
    }),
  ).toThrowErrorMatchingSnapshot();
  expect(() =>
    jestExpect({value: 3}).toEqual({
      value: jestExpect.not.toBeWithinRange(5, 7),
    }),
  ).not.toThrow();
});

it('prints the message of each field of a reused asymmetric matcher', () => {
  const range = jestExpect.toBeWithinRange(1, 10);

  expect(() =>
    jestExpect({a: 15, b: 20, c: 5}).toEqual({a: range, b: range, c: range}),
  ).toThrowErrorMatchingSnapshot();
});

it('prints the message of an asymmetric matcher on one line', () => {
  jestExpect.extend({
    toBeMultiLine(actual: unknown) {
      return {
        message: () =>
          `${this.utils.matcherHint('toBeMultiLine')}\n\nReceived: ${this.utils.printReceived(actual)}`,
        pass: false,
      };
    },
  });

  expect(() =>
    jestExpect({value: 1}).toEqual({value: jestExpect.toBeMultiLine()}),
  ).toThrowErrorMatchingSnapshot();
});

it('prints an asymmetric matcher without a message as before', () => {
  jestExpect.extend({
    toHaveAMessageThatThrows() {
      return {
        message: () => {
          throw new Error('broken message');
        },
        pass: false,
      };
    },
    toHaveAnEmptyMessage() {
      return {message: () => '', pass: false};
    },
  });

  expect(() =>
    jestExpect({a: 1, b: 2}).toEqual({
      a: jestExpect.toHaveAnEmptyMessage(),
      b: jestExpect.toHaveAMessageThatThrows(),
    }),
  ).toThrowErrorMatchingSnapshot();
});

it('prints an async asymmetric matcher as before', () => {
  jestExpect.extend({
    async toBeResolvedLater() {
      return {message: () => 'resolved later', pass: false};
    },
  });

  expect(() =>
    jestExpect({value: 1}).toEqual({value: jestExpect.toBeResolvedLater()}),
  ).toThrowErrorMatchingSnapshot();
});

describe('message of a failed asymmetric matcher', () => {
  class Account {
    #balance: number;

    constructor(balance: number) {
      this.#balance = balance;
    }

    readBalance() {
      return this.#balance;
    }
  }

  it('runs the matcher on the original value, not on a copy', () => {
    jestExpect.extend({
      toBeRich(account: Account) {
        try {
          const balance = account.readBalance();
          return {message: () => `balance is ${balance}`, pass: balance > 100};
        } catch {
          return {message: () => 'not an account', pass: false};
        }
      },
    });
    const matcher = jestExpect.toBeRich();
    const account = new Account(5);

    expect(() => jestExpect({a: account}).toEqual({a: matcher})).toThrow(
      'toBeRich<> (balance is 5)',
    );
    expect(() => jestExpect({a: matcher}).toEqual({a: account})).toThrow(
      'toBeRich<> (balance is 5)',
    );
  });

  it('runs the original matcher, not a copy', () => {
    jestExpect.extend({
      toBeMoreThan(actual: number, account: Account) {
        const balance = account.readBalance();
        return {
          message: () => `${actual} is not more than ${balance}`,
          pass: actual > balance,
        };
      },
    });

    expect(() =>
      jestExpect({a: 1}).toEqual({a: jestExpect.toBeMoreThan(new Account(5))}),
    ).toThrow('(1 is not more than 5)');
  });

  it('does not run the matcher again to get the message', () => {
    let calls = 0;
    jestExpect.extend({
      toCountCalls() {
        const call = ++calls;
        return {message: () => `call ${call}`, pass: false};
      },
    });

    // One call for the comparison and one call for the diff
    expect(() =>
      jestExpect({a: 1}).toEqual({a: jestExpect.toCountCalls()}),
    ).toThrow('(call 2)');
    expect(calls).toBe(2);
  });

  it.each([
    ['in the parent', (shared: unknown) => shared],
    ['in a nested object', (shared: unknown) => ({nested: shared})],
  ])('shows no message for an object used twice: %s', (_, wrap) => {
    const shared = wrap({a: jestExpect.toBeWithinRange(1, 10)});

    expect(() =>
      jestExpect({x: wrap({a: 15}), y: wrap({a: 20})}).toEqual({
        x: shared,
        y: shared,
      }),
    ).toThrow(
      expect.objectContaining({
        message: expect.not.stringContaining('to be within range'),
      }),
    );
  });

  it('shows the message when only the received object is circular', () => {
    const received: Record<string, unknown> = {a: 15};
    received.self = received;

    expect(() =>
      jestExpect(received).toEqual({
        a: jestExpect.toBeWithinRange(1, 10),
        self: jestExpect.anything(),
      }),
    ).toThrow('to be within range');
  });

  it('shows no message for a matcher on both sides', () => {
    const matcher = jestExpect.toBeWithinRange(1, 10);

    expect(() =>
      jestExpect({a: matcher, b: 1}).toEqual({a: matcher, b: 2}),
    ).toThrow(
      expect.objectContaining({
        message: expect.not.stringContaining('to be within range'),
      }),
    );
  });

  it('gets the message of a value that was not matched before', () => {
    const matcher: unknown = jestExpect.toBeWithinRange(1, 10);
    if (!(matcher instanceof AsymmetricMatcher)) {
      throw new TypeError('expected an asymmetric matcher');
    }

    expect(matcher.getMismatchMessage?.(15)).toContain('15');
    expect(matcher.asymmetricMatch(20)).toBe(false);
    expect(matcher.getMismatchMessage?.(15)).toContain('15');
    expect(matcher.getMismatchMessage?.(5)).toBeUndefined();
  });
});

it('runs an async asymmetric matcher only for the comparison and the diff', () => {
  let calls = 0;
  jestExpect.extend({
    async toCountAsyncCalls() {
      calls++;
      return {message: () => 'async', pass: false};
    },
  });

  expect(() =>
    jestExpect({a: 1}).toEqual({a: jestExpect.toCountAsyncCalls()}),
  ).toThrow('toCountAsyncCalls<>,');
  expect(calls).toBe(2);
});

it('prints the Symbol into the error message', () => {
  const foo = Symbol('foo');
  const bar = Symbol('bar');

  expect(() =>
    jestExpect({a: foo}).toEqual({
      a: jestExpect.toBeSymbol(bar),
    }),
  ).toThrowErrorMatchingSnapshot();
});

it('allows overriding existing extension', () => {
  jestExpect.extend({
    toAllowOverridingExistingMatcher(_expected: unknown) {
      return {message: () => '', pass: _expected === 'bar'};
    },
  });

  jestExpect('foo').not.toAllowOverridingExistingMatcher();

  jestExpect.extend({
    toAllowOverridingExistingMatcher(_expected: unknown) {
      return {message: () => '', pass: _expected === 'foo'};
    },
  });

  jestExpect('foo').toAllowOverridingExistingMatcher();
});

it('throws descriptive errors for invalid matchers', () => {
  expect(() =>
    jestExpect.extend({
      // @ts-expect-error: Testing runtime error
      default: undefined,
    }),
  ).toThrow(
    'expect.extend: `default` is not a valid matcher. Must be a function, is "undefined"',
  );
  expect(() =>
    jestExpect.extend({
      // @ts-expect-error: Testing runtime error
      default: 42,
    }),
  ).toThrow(
    'expect.extend: `default` is not a valid matcher. Must be a function, is "number"',
  );
  expect(() =>
    jestExpect.extend({
      // @ts-expect-error: Testing runtime error
      default: 'foobar',
    }),
  ).toThrow(
    'expect.extend: `default` is not a valid matcher. Must be a function, is "string"',
  );
});
