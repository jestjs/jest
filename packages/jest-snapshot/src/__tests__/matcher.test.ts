/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {stripVTControlCharacters} from 'node:util';
import type {SyncExpectationResult} from 'expect';
import {type Context, toMatchInlineSnapshot, toMatchSnapshot} from '../';

test('returns matcher name, expected, actual and snapshot path values', () => {
  const testIdentity = {};
  const match = jest.fn((_options: unknown) => ({
    actual: 'a',
    expected: 'b',
  }));
  const mockedContext = {
    currentTestIdentity: () => testIdentity,
    snapshotState: {
      match,
      snapshotPath: '/path/to/test.snap',
    },
  } as unknown as Context;

  const matcherResult = toMatchSnapshot.call(mockedContext, {
    a: 1,
  });
  const inlineMatcherResult = toMatchInlineSnapshot.call(mockedContext, {
    a: 1,
  });

  expect(matcherResult).toEqual(
    expect.objectContaining({
      actual: 'a',
      expected: 'b',
      name: 'toMatchSnapshot',
      snapshotPath: '/path/to/test.snap',
    }),
  );
  expect(inlineMatcherResult).not.toHaveProperty('snapshotPath');
  expect(match).toHaveBeenCalledWith(expect.objectContaining({testIdentity}));
});

test('returns the snapshot path only for external failed property snapshots', () => {
  const testIdentity = {};
  const fail = jest.fn(
    (
      _testName: string,
      _received: unknown,
      _key?: string,
      _testIdentity?: object,
    ) => 'test name 1',
  );
  const mockedContext = {
    currentTestIdentity: () => testIdentity,
    currentTestName: 'test name',
    equals: () => false,
    snapshotState: {
      expand: false,
      fail,
      snapshotPath: '/path/to/test.snap',
    },
    utils: {iterableEquality: jest.fn(), subsetEquality: jest.fn()},
  } as unknown as Context;
  const received = {value: 1};

  const matcherResult = toMatchSnapshot.call(mockedContext, received, {
    value: 2,
  });
  const inlineMatcherResult = toMatchInlineSnapshot.call(
    mockedContext,
    received,
    {value: 2},
  );

  expect(matcherResult).toEqual(
    expect.objectContaining({
      name: 'toMatchSnapshot',
      pass: false,
      snapshotPath: '/path/to/test.snap',
    }),
  );
  expect(inlineMatcherResult).not.toHaveProperty('snapshotPath');
  expect(fail).toHaveBeenCalledWith(
    'test name',
    received,
    undefined,
    testIdentity,
  );
});

test('uses custom matcherName from context in toMatchSnapshot and toMatchInlineSnapshot', () => {
  const match = jest.fn(() => ({
    actual: 'actual',
    count: 1,
    expected: 'expected',
    pass: false,
  }));
  const customContext = {
    currentTestName: 'custom test',
    matcherName: 'toMatchCustomSnapshot',
    snapshotState: {
      expand: false,
      match,
      snapshotFormat: {},
      snapshotPath: '/path/to/test.snap',
    },
  } as unknown as Context;

  const result = toMatchSnapshot.call(
    customContext,
    'actual',
  ) as SyncExpectationResult & {name?: string};
  expect(result.name).toBe('toMatchCustomSnapshot');
  expect(stripVTControlCharacters(result.message())).toContain(
    'expect(received).toMatchCustomSnapshot()',
  );
  expect(stripVTControlCharacters(result.message())).not.toContain(
    'toMatchSnapshot',
  );

  expect(() =>
    toMatchSnapshot.call(
      customContext,
      'actual',
      null as unknown as object,
      'hint',
    ),
  ).toThrow(
    "To provide a hint without properties: toMatchCustomSnapshot('hint')",
  );

  expect(() =>
    toMatchSnapshot.call({...customContext, isNot: true} as Context, 'actual'),
  ).toThrow('toMatchCustomSnapshot');

  const inlineResult = toMatchInlineSnapshot.call(
    {...customContext, matcherName: 'toMatchCustomInlineSnapshot'} as Context,
    'actual',
  ) as SyncExpectationResult & {name?: string};
  expect(inlineResult.name).toBe('toMatchCustomInlineSnapshot');
  expect(stripVTControlCharacters(inlineResult.message())).toContain(
    'expect(received).toMatchCustomInlineSnapshot()',
  );
  expect(stripVTControlCharacters(inlineResult.message())).not.toContain(
    'toMatchInlineSnapshot',
  );
});
