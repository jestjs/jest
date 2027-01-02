/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 */

import {equals, getObjectKeys, isA, iterableEquality} from '@jest/expect-utils';
import {pluralize} from 'jest-util';
import {getCustomEqualityTesters, getState} from './jestMatchersObject';
import {matcherUtils} from './matcherUtils';
import type {
  AsymmetricMatcher as AsymmetricMatcherInterface,
  MatcherContext,
  MatcherState,
} from './types';

const functionToString = Function.prototype.toString;

function fnNameFor(func: () => unknown) {
  if (func.name) {
    return func.name;
  }

  const matches = functionToString
    .call(func)
    .match(/^(?:async)?\s*function\s*(?:\*\s*)?([\w$]+)\s*\(/);
  return matches ? matches[1] : '<anonymous>';
}

export function hasProperty(
  obj: object | null,
  property: string | symbol,
): boolean {
  let current = obj;

  while (current) {
    if (Object.prototype.hasOwnProperty.call(current, property)) {
      return true;
    }

    current = Object.getPrototypeOf(current);
  }

  return false;
}

export abstract class AsymmetricMatcher<
  T,
> implements AsymmetricMatcherInterface {
  $$typeof = Symbol.for('jest.asymmetricMatcher');

  constructor(
    protected sample: T,
    protected inverse = false,
  ) {}

  protected getMatcherContext(): MatcherContext {
    return {
      customTesters: getCustomEqualityTesters(),
      // eslint-disable-next-line @typescript-eslint/no-empty-function
      dontThrow: () => {},
      ...getState<MatcherState>(),
      equals,
      isNot: this.inverse,
      utils: matcherUtils,
    };
  }

  abstract asymmetricMatch(other: unknown): boolean;
  abstract toString(): string;
  getExpectedType?(): string;
  toAsymmetricMatcher?(): string;
}

// The build keeps `Object` and `Array` pointing at the originals. A setup file
// or a custom environment can replace the global ones that tests pass to `any`.
const isObjectConstructor = (sample: unknown): boolean =>
  sample === Object || sample === globalThis.Object;

const isArrayConstructor = (sample: unknown): boolean =>
  sample === Array || sample === globalThis.Array;

const ANY_EXPECTS_CONSTRUCTOR =
  'any() expects to be passed a constructor function. ' +
  'Please pass one or use anything() to match any object.';

class Any extends AsymmetricMatcher<any> {
  constructor(sample: unknown) {
    if (sample === undefined) {
      throw new TypeError(ANY_EXPECTS_CONSTRUCTOR);
    }
    super(sample);
  }

  asymmetricMatch(other: unknown) {
    if (this.sample === String) {
      // eslint-disable-next-line unicorn/no-instanceof-builtins
      return typeof other === 'string' || other instanceof String;
    }

    if (this.sample === Number) {
      // eslint-disable-next-line unicorn/no-instanceof-builtins
      return typeof other === 'number' || other instanceof Number;
    }

    if (this.sample === Function) {
      // eslint-disable-next-line unicorn/no-instanceof-builtins
      return typeof other === 'function' || other instanceof Function;
    }

    if (this.sample === Boolean) {
      // eslint-disable-next-line unicorn/no-instanceof-builtins
      return typeof other === 'boolean' || other instanceof Boolean;
    }

    if (this.sample === BigInt) {
      // eslint-disable-next-line unicorn/no-instanceof-builtins
      return typeof other === 'bigint' || other instanceof BigInt;
    }

    if (this.sample === Symbol) {
      // eslint-disable-next-line unicorn/no-instanceof-builtins
      return typeof other === 'symbol' || other instanceof Symbol;
    }

    if (isObjectConstructor(this.sample)) {
      return typeof other === 'object';
    }

    if (isArrayConstructor(this.sample)) {
      return Array.isArray(other);
    }

    try {
      return other instanceof this.sample;
    } catch (error) {
      // An arrow function, a method or a non-function has no prototype to
      // check against.
      if (
        typeof this.sample?.prototype === 'object' &&
        this.sample.prototype !== null
      ) {
        throw error;
      }
      throw new TypeError(ANY_EXPECTS_CONSTRUCTOR, {cause: error});
    }
  }

  toString() {
    return 'Any';
  }

  override getExpectedType() {
    if (this.sample === String) {
      return 'string';
    }

    if (this.sample === Number) {
      return 'number';
    }

    if (this.sample === Function) {
      return 'function';
    }

    if (isObjectConstructor(this.sample)) {
      return 'object';
    }

    if (this.sample === Boolean) {
      return 'boolean';
    }

    if (isArrayConstructor(this.sample)) {
      return 'array';
    }

    return fnNameFor(this.sample);
  }

  override toAsymmetricMatcher() {
    return `Any<${fnNameFor(this.sample)}>`;
  }
}

class Anything extends AsymmetricMatcher<void> {
  asymmetricMatch(other: unknown) {
    return other != null;
  }

  toString() {
    return 'Anything';
  }

  // No getExpectedType method, because it matches either null or undefined.

  override toAsymmetricMatcher() {
    return 'Anything';
  }
}

class ArrayContaining extends AsymmetricMatcher<Array<unknown>> {
  constructor(sample: Array<unknown>, inverse = false) {
    super(sample, inverse);
  }

  asymmetricMatch(other: unknown) {
    if (!Array.isArray(this.sample)) {
      throw new TypeError(
        `You must provide an array to ${this.toString()}, not '${typeof this
          .sample}'.`,
      );
    }

    const matcherContext = this.getMatcherContext();
    // Holes are ignored, as they were by `every`/`some` before.
    const sample: Array<unknown> = [];
    for (let index = 0; index < this.sample.length; index++) {
      if (index in this.sample) {
        sample.push(this.sample[index]);
      }
    }
    const result =
      sample.length === 0 ||
      (Array.isArray(other) &&
        this.#matchesEachReceivedItemOnce(sample, other, matcherContext));

    return this.inverse ? !result : result;
  }

  // Each expected item must match a distinct received item, so that
  // `arrayContaining([any(Number), any(Number)])` needs two numbers.
  #matchesEachReceivedItemOnce(
    sample: Array<unknown>,
    other: Array<unknown>,
    matcherContext: MatcherContext,
  ): boolean {
    const received: Array<unknown> = [];
    for (let index = 0; index < other.length; index++) {
      if (index in other) {
        received.push(other[index]);
      }
    }
    if (sample.length > received.length) {
      return false;
    }

    const testers = [...matcherContext.customTesters, iterableEquality];
    // Comparisons are computed lazily and cached, so items after a match
    // are not compared (a throwing getter or an iterator there is left
    // alone) and no pair is ever compared twice.
    const matches = sample.map(() => new Map<number, boolean>());
    const isMatch = (itemIndex: number, otherIndex: number): boolean => {
      let match = matches[itemIndex].get(otherIndex);
      if (match === undefined) {
        match = equals(sample[itemIndex], received[otherIndex], testers);
        matches[itemIndex].set(otherIndex, match);
      }
      return match;
    };

    // Greedy pass first: in the common case each expected item stops at
    // its first unused match, instead of comparing every pair.
    const matchedItemForOther: Array<number> = received.map(() => -1);
    const freeOtherIndexes = new Set(received.map((_, index) => index));
    const unmatchedItemIndexes: Array<number> = [];
    for (let itemIndex = 0; itemIndex < sample.length; itemIndex++) {
      let matchedOtherIndex = -1;
      for (const otherIndex of freeOtherIndexes) {
        if (isMatch(itemIndex, otherIndex)) {
          matchedOtherIndex = otherIndex;
          break;
        }
      }
      if (matchedOtherIndex === -1) {
        unmatchedItemIndexes.push(itemIndex);
      } else {
        freeOtherIndexes.delete(matchedOtherIndex);
        matchedItemForOther[matchedOtherIndex] = itemIndex;
      }
    }
    if (unmatchedItemIndexes.length === 0) {
      return true;
    }

    // Greedy matching can take the only received item another expected
    // item can match, so try to reassign earlier matches (augmenting
    // paths) for the items it left unmatched before giving up.
    const assign = (itemIndex: number, seen: Set<number>): boolean => {
      for (let otherIndex = 0; otherIndex < received.length; otherIndex++) {
        if (seen.has(otherIndex) || !isMatch(itemIndex, otherIndex)) {
          continue;
        }
        seen.add(otherIndex);
        const matchedItem = matchedItemForOther[otherIndex];
        if (matchedItem === -1 || assign(matchedItem, seen)) {
          matchedItemForOther[otherIndex] = itemIndex;
          return true;
        }
      }
      return false;
    };

    return unmatchedItemIndexes.every(itemIndex =>
      assign(itemIndex, new Set()),
    );
  }

  toString() {
    return `Array${this.inverse ? 'Not' : ''}Containing`;
  }

  override getExpectedType() {
    return 'array';
  }
}

class ArrayOf extends AsymmetricMatcher<unknown> {
  asymmetricMatch(other: unknown) {
    const matcherContext = this.getMatcherContext();
    const result =
      Array.isArray(other) &&
      other.every(item =>
        equals(this.sample, item, [
          ...matcherContext.customTesters,
          iterableEquality,
        ]),
      );

    return this.inverse ? !result : result;
  }

  toString() {
    return `${this.inverse ? 'Not' : ''}ArrayOf`;
  }

  override getExpectedType() {
    return 'array';
  }
}

class ObjectContaining extends AsymmetricMatcher<
  Record<string | symbol, unknown>
> {
  constructor(sample: Record<string | symbol, unknown>, inverse = false) {
    super(sample, inverse);
  }

  asymmetricMatch(other: any) {
    // Ensures that the argument passed to the objectContaining method is an object
    if (typeof this.sample !== 'object' || this.sample === null) {
      throw new TypeError(
        `You must provide an object to ${this.toString()}, not '${
          this.sample === null ? 'null' : typeof this.sample
        }'.`,
      );
    }

    // Ensures that the argument passed to the expect function is an object
    // This is necessary to avoid matching of non-object values
    // Functions and classes can have properties too
    // Arrays are a special type of object, but having a valid match with a standard object
    // does not make sense, hence we do a simple array check
    if (
      (typeof other !== 'object' && typeof other !== 'function') ||
      Array.isArray(other)
    ) {
      return false;
    }

    let result = true;

    const matcherContext = this.getMatcherContext();
    const objectKeys = getObjectKeys(this.sample);

    for (const key of objectKeys) {
      if (
        !hasProperty(other, key) ||
        !equals(this.sample[key], other[key], [
          ...matcherContext.customTesters,
          iterableEquality,
        ])
      ) {
        result = false;
        break;
      }
    }

    return this.inverse ? !result : result;
  }

  toString() {
    return `Object${this.inverse ? 'Not' : ''}Containing`;
  }

  override getExpectedType() {
    return 'object';
  }
}

class StringContaining extends AsymmetricMatcher<string> {
  constructor(sample: string, inverse = false) {
    if (!isA('String', sample)) {
      throw new Error('Expected is not a string');
    }
    super(sample, inverse);
  }

  asymmetricMatch(other: unknown) {
    const result = isA<string>('String', other) && other.includes(this.sample);

    return this.inverse ? !result : result;
  }

  toString() {
    return `String${this.inverse ? 'Not' : ''}Containing`;
  }

  override getExpectedType() {
    return 'string';
  }
}

class StringMatching extends AsymmetricMatcher<RegExp> {
  constructor(sample: string | RegExp, inverse = false) {
    if (!isA('String', sample) && !isA('RegExp', sample)) {
      throw new Error('Expected is not a String or a RegExp');
    }
    super(new RegExp(sample), inverse);
  }

  asymmetricMatch(other: unknown) {
    const result = isA<string>('String', other) && this.sample.test(other);

    return this.inverse ? !result : result;
  }

  toString() {
    return `String${this.inverse ? 'Not' : ''}Matching`;
  }

  override getExpectedType() {
    return 'string';
  }
}

class CloseTo extends AsymmetricMatcher<number> {
  private readonly precision: number;

  constructor(sample: number, precision = 2, inverse = false) {
    if (!isA('Number', sample)) {
      throw new Error('Expected is not a Number');
    }

    if (!isA('Number', precision)) {
      throw new Error('Precision is not a Number');
    }

    super(sample);
    this.inverse = inverse;
    this.precision = precision;
  }

  asymmetricMatch(other: unknown) {
    if (!isA<number>('Number', other)) {
      return false;
    }
    let result: boolean;
    if (
      (other === Infinity && this.sample === Infinity) ||
      (other === -Infinity && this.sample === -Infinity)
    ) {
      result = true; // Infinity - Infinity and -Infinity - -Infinity are NaN
    } else {
      result =
        Math.abs(this.sample - other) < Math.pow(10, -this.precision) / 2;
    }
    return this.inverse ? !result : result;
  }

  toString() {
    return `Number${this.inverse ? 'Not' : ''}CloseTo`;
  }

  override getExpectedType() {
    return 'number';
  }

  override toAsymmetricMatcher(): string {
    return [
      this.toString(),
      this.sample,
      `(${pluralize('digit', this.precision)})`,
    ].join(' ');
  }
}

export const any = (expectedObject: unknown): Any => new Any(expectedObject);
export const anything = (): Anything => new Anything();
export const arrayContaining = (sample: Array<unknown>): ArrayContaining =>
  new ArrayContaining(sample);
export const arrayNotContaining = (sample: Array<unknown>): ArrayContaining =>
  new ArrayContaining(sample, true);
export const arrayOf = (sample: unknown): ArrayOf => new ArrayOf(sample);
export const notArrayOf = (sample: unknown): ArrayOf =>
  new ArrayOf(sample, true);
export const objectContaining = (
  sample: Record<string, unknown>,
): ObjectContaining => new ObjectContaining(sample);
export const objectNotContaining = (
  sample: Record<string, unknown>,
): ObjectContaining => new ObjectContaining(sample, true);
export const stringContaining = (expected: string): StringContaining =>
  new StringContaining(expected);
export const stringNotContaining = (expected: string): StringContaining =>
  new StringContaining(expected, true);
export const stringMatching = (expected: string | RegExp): StringMatching =>
  new StringMatching(expected);
export const stringNotMatching = (expected: string | RegExp): StringMatching =>
  new StringMatching(expected, true);
export const closeTo = (expected: number, precision?: number): CloseTo =>
  new CloseTo(expected, precision);
export const notCloseTo = (expected: number, precision?: number): CloseTo =>
  new CloseTo(expected, precision, true);
