/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {stripVTControlCharacters} from 'node:util';
import {
  createEmptyTestResult,
  makeEmptyAggregatedTestResult,
} from '@jest/test-result';
import {makeGlobalConfig, makeProjectConfig} from '@jest/test-utils';
import Status from '../Status';

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

test.each([
  ['first', 'second'],
  ['second', 'first'],
])(
  'removes only the %s project when a file runs in two projects',
  (finished, running) => {
    const testPath = '/root/shared.test.js';
    const makeConfig = (name: string) =>
      makeProjectConfig({
        displayName: {color: 'white', name},
        id: name,
        rootDir: '/root',
      });
    const configs = [makeConfig('first'), makeConfig('second')];
    const status = new Status(makeGlobalConfig());
    for (const config of configs) {
      status.testStarted(testPath, config);
    }

    status.testFinished(
      configs.find(({id}) => id === finished)!,
      {...createEmptyTestResult(), testFilePath: testPath},
      makeEmptyAggregatedTestResult(),
    );
    jest.runAllTimers();

    const content = stripVTControlCharacters(status.get().content);
    expect(content).toContain(running);
    expect(content).not.toContain(finished);
  },
);
