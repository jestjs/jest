/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {type Context, toThrowErrorMatchingSnapshot} from '../';

const mockedMatch = jest.fn<
  (args: {received: string; testName: string}) => unknown
>(() => ({
  actual: 'coconut',
  expected: 'coconut',
}));

const mockedContext = {
  snapshotState: {match: mockedMatch},
} as unknown as Context;

afterEach(() => {
  jest.clearAllMocks();
});

it('throw matcher can take func', () => {
  toThrowErrorMatchingSnapshot.call(
    mockedContext,
    () => {
      throw new Error('coconut');
    },
    undefined,
    false,
  );

  expect(mockedMatch).toHaveBeenCalledTimes(1);
  expect(mockedMatch).toHaveBeenCalledWith(
    expect.objectContaining({received: 'coconut', testName: ''}),
  );
});

it('throws when the hint is not a string', () => {
  expect(() =>
    toThrowErrorMatchingSnapshot.call(
      mockedContext,
      () => {
        throw new Error('coconut');
      },
      7 as unknown as string,
      false,
    ),
  ).toThrow(/must be a string/);
  expect(mockedMatch).not.toHaveBeenCalled();
});

describe('throw matcher from promise', () => {
  it('can take error', () => {
    toThrowErrorMatchingSnapshot.call(
      mockedContext,
      new Error('coco'),
      'testName',
      true,
    );

    expect(mockedMatch).toHaveBeenCalledTimes(1);
    expect(mockedMatch).toHaveBeenCalledWith(
      expect.objectContaining({received: 'coco', testName: ''}),
    );
  });

  it('can take custom error', () => {
    class CustomError extends Error {}

    toThrowErrorMatchingSnapshot.call(
      mockedContext,
      new CustomError('nut'),
      'testName',
      true,
    );

    expect(mockedMatch).toHaveBeenCalledTimes(1);
    expect(mockedMatch).toHaveBeenCalledWith(
      expect.objectContaining({received: 'nut', testName: ''}),
    );
  });
});

describe('throw matcher with a value that is not an error', () => {
  const primitives: Array<[name: string, value: unknown, received: string]> = [
    ['a string', 'boom', 'boom'],
    ['an empty string', '', ''],
    ['a number', 42, '42'],
    ['null', null, 'null'],
    ['undefined', undefined, 'undefined'],
    ['a symbol', Symbol('boom'), 'Symbol(boom)'],
  ];

  it.each(primitives)(
    'can take %s thrown by a function',
    (_name, thrown, received) => {
      toThrowErrorMatchingSnapshot.call(
        mockedContext,
        () => {
          throw thrown;
        },
        undefined,
        false,
      );

      expect(mockedMatch).toHaveBeenCalledTimes(1);
      expect(mockedMatch).toHaveBeenCalledWith(
        expect.objectContaining({received}),
      );
    },
  );

  it.each(primitives)(
    'can take %s that a promise rejected with',
    (_name, rejection, received) => {
      toThrowErrorMatchingSnapshot.call(
        {...mockedContext, promise: 'rejects'},
        rejection,
        undefined,
        true,
      );

      expect(mockedMatch).toHaveBeenCalledTimes(1);
      expect(mockedMatch).toHaveBeenCalledWith(
        expect.objectContaining({received}),
      );
    },
  );

  it('keeps the snapshot of an object without a message', () => {
    toThrowErrorMatchingSnapshot.call(
      mockedContext,
      () => {
        // eslint-disable-next-line no-throw-literal
        throw {code: 'coconut'};
      },
      undefined,
      false,
    );

    expect(mockedMatch).toHaveBeenCalledTimes(1);
    expect(mockedMatch).toHaveBeenCalledWith(
      expect.objectContaining({received: undefined}),
    );
  });

  it.each([
    ['a string', 'boom'],
    ['undefined', undefined],
  ])('does not take %s that a promise resolved to', (_name, value) => {
    expect(() =>
      toThrowErrorMatchingSnapshot.call(
        {...mockedContext, promise: 'resolves'},
        value,
        undefined,
        true,
      ),
    ).toThrow(/did not throw/);
    expect(mockedMatch).not.toHaveBeenCalled();
  });

  it.each([
    ['a string', 'boom'],
    ['undefined', undefined],
  ])('does not take %s from a custom matcher', (_name, value) => {
    expect(() =>
      toThrowErrorMatchingSnapshot.call(mockedContext, value, undefined, true),
    ).toThrow(/did not throw/);
    expect(mockedMatch).not.toHaveBeenCalled();
  });
});

describe('cause chain', () => {
  const snapshotOf = (received: unknown) => {
    toThrowErrorMatchingSnapshot.call(mockedContext, received, undefined, true);

    expect(mockedMatch).toHaveBeenCalledTimes(1);

    return mockedMatch.mock.calls[0][0].received;
  };

  it('walks a chain of causes', () => {
    const inner = new Error('inner');
    const middle = new Error('middle', {cause: inner});

    expect(snapshotOf(new Error('outer', {cause: middle}))).toBe(
      'outer\nCause: middle\nCause: inner',
    );
  });

  it('marks an error that is its own cause', () => {
    const error: Error & {cause?: unknown} = new Error('outer');
    error.cause = error;

    expect(snapshotOf(error)).toBe('outer\nCause: [Circular cause]');
  });

  it('marks a cause chain that loops back to an earlier error', () => {
    const outer: Error & {cause?: unknown} = new Error('outer');
    const inner: Error & {cause?: unknown} = new Error('inner');
    outer.cause = inner;
    inner.cause = outer;

    expect(snapshotOf(outer)).toBe(
      'outer\nCause: inner\nCause: [Circular cause]',
    );
  });

  it('marks a proxy that returns itself as its own cause', () => {
    const target = new Error('proxied');
    const proxy: Error = new Proxy(target, {
      get: (object, property, receiver) =>
        property === 'cause' ? proxy : Reflect.get(object, property, receiver),
      has: (object, property) =>
        property === 'cause' || Reflect.has(object, property),
    });

    expect(snapshotOf(new Error('outer', {cause: proxy}))).toBe(
      'outer\nCause: proxied\nCause: [Circular cause]',
    );
  });

  it.each([
    ['an object tagged as an Error', {[Symbol.toStringTag]: 'Error'}],
    ['a null prototype object', Object.assign(Object.create(null), {cause: 1})],
    // eslint-disable-next-line no-new-wrappers, unicorn/new-for-builtins
    ['a boxed primitive', new String('boxed')],
    ['a number', 42],
  ])('ignores a cause that is %s', (_name, cause) => {
    expect(snapshotOf(new Error('outer', {cause}))).toBe('outer');
  });
});
