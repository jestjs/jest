/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {TestPathPatterns} from '@jest/pattern';
import {makeGlobalConfig} from '@jest/test-utils';
import updateGlobalConfig from '../updateGlobalConfig';

const configWithPaths = makeGlobalConfig({
  findRelatedTests: true,
  nonFlagArgs: ['file1.js'],
});

test.each([[['foo']], [[]]])(
  'clears the file paths when only path patterns are passed: %j',
  testPathPatterns => {
    expect(
      updateGlobalConfig(configWithPaths, {testPathPatterns}),
    ).toMatchObject({
      findRelatedTests: false,
      nonFlagArgs: [],
      testPathPatterns: new TestPathPatterns(testPathPatterns),
    });
  },
);

test.each([{findRelatedTests: true}, {nonFlagArgs: ['file2.js']}])(
  'keeps the file paths that are passed together with path patterns: %j',
  paths => {
    expect(
      updateGlobalConfig(configWithPaths, {
        ...paths,
        testPathPatterns: ['foo'],
      }),
    ).toMatchObject({
      findRelatedTests: true,
      nonFlagArgs: ['file1.js'],
      ...paths,
    });
  },
);

test('keeps the file paths when no path patterns are passed', () => {
  expect(
    updateGlobalConfig(configWithPaths, {
      mode: 'watch',
      testNamePattern: 'foo',
    }),
  ).toMatchObject({findRelatedTests: true, nonFlagArgs: ['file1.js']});
});
