/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {tmpdir} from 'os';
import * as path from 'path';
import * as fs from 'graceful-fs';
import {
  type Context,
  SnapshotState,
  toMatchInlineSnapshot,
  toMatchSnapshot,
  toThrowErrorMatchingSnapshot,
} from '../';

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
  const fail = jest.fn((_options: unknown) => 'test name 2.1');
  const mockedContext = {
    currentTestIdentity: () => testIdentity,
    currentTestName: 'test name',
    currentTestNameOccurrence: () => 2,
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
  expect(fail).toHaveBeenCalledWith({
    nameOccurrence: 2,
    testIdentity,
    testName: 'test name',
  });
});

describe('snapshot key', () => {
  let rootDir: string;

  beforeEach(() => {
    rootDir = fs.mkdtempSync(
      path.join(tmpdir(), 'jest-snapshot-matcher-test-'),
    );
  });

  afterEach(() => {
    fs.rmSync(rootDir, {recursive: true});
  });

  test.each([
    {
      currentTestName: 'test name',
      hint: 'hint',
      key: 'test name \u203A hint 1',
    },
    {currentTestName: 'test name', hint: null, key: 'test name 1'},
    {currentTestName: 'test name', hint: 5, key: 'test name \u203A 5 1'},
    {currentTestName: undefined, hint: 'hint', key: 'hint 1'},
  ])(
    'is `$key` for test name $currentTestName and hint $hint',
    ({currentTestName, hint, key}) => {
      const snapshotState = new SnapshotState(path.join(rootDir, 'a.snap'), {
        rootDir,
        snapshotFormat: {},
        updateSnapshot: 'new',
      });

      toThrowErrorMatchingSnapshot.call(
        {currentTestName, snapshotState} as unknown as Context,
        () => {
          throw new Error('message');
        },
        hint as string,
      );
      snapshotState.save();

      expect(fs.readFileSync(path.join(rootDir, 'a.snap'), 'utf8')).toContain(
        `exports[\`${key}\`]`,
      );
    },
  );
});
