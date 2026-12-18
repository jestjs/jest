/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {stripVTControlCharacters} from 'node:util';
import type {SyncExpectationResult} from 'expect';
import {
  type Context,
  toThrowErrorMatchingInlineSnapshot,
  toThrowErrorMatchingSnapshot,
} from '../';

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

it('uses custom matcherName from context in throw snapshot matchers', () => {
  const customMatch = jest.fn(() => ({
    actual: 'actual',
    count: 1,
    expected: 'expected',
    pass: false,
  }));
  const customContext = {
    matcherName: 'toThrowCustomSnapshot',
    snapshotState: {
      expand: false,
      match: customMatch,
      snapshotFormat: {},
      snapshotPath: '/path/to/test.snap',
    },
  } as unknown as Context;

  const result = toThrowErrorMatchingSnapshot.call(customContext, () => {
    throw new Error('boom');
  }) as SyncExpectationResult & {name?: string};
  expect(result.name).toBe('toThrowCustomSnapshot');
  expect(stripVTControlCharacters(result.message())).toContain(
    'expect(received).toThrowCustomSnapshot()',
  );
  expect(stripVTControlCharacters(result.message())).not.toContain(
    'toThrowErrorMatchingSnapshot',
  );

  expect(() =>
    toThrowErrorMatchingInlineSnapshot.call(
      {...customContext, matcherName: 'toThrowCustomInlineSnapshot'} as Context,
      'not a function',
    ),
  ).toThrow('toThrowCustomInlineSnapshot');
});
