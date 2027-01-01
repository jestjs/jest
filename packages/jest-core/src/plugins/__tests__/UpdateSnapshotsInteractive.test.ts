/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import {PassThrough} from 'node:stream';
import type {ReadStream, WriteStream} from 'node:tty';
import {TestPathPatterns} from '@jest/pattern';
import {
  type AggregatedResult,
  type AssertionResult,
  createEmptyTestResult,
  makeEmptyAggregatedTestResult,
} from '@jest/test-result';
import {makeGlobalConfig} from '@jest/test-utils';
import {type AllowedConfigOptions, JestHook} from 'jest-watcher';
import UpdateSnapshotsInteractivePlugin from '../UpdateSnapshotsInteractive';

test('selects a file with special characters in its path', async () => {
  const testFilePath = path.resolve('/project/[id].test.js');
  const testResult = createEmptyTestResult();
  const results: AggregatedResult = {
    ...makeEmptyAggregatedTestResult(),
    numFailedTests: 1,
    testResults: [
      {
        ...testResult,
        snapshot: {...testResult.snapshot, unmatched: 1},
        testFilePath,
        testResults: [
          {fullName: 'matches', status: 'failed'} as AssertionResult,
        ],
      },
    ],
  };
  const plugin = new UpdateSnapshotsInteractivePlugin({
    stdin: new PassThrough() as unknown as ReadStream,
    stdout: new PassThrough() as unknown as WriteStream,
  });
  const hooks = new JestHook();
  plugin.apply(hooks.getSubscriber());
  hooks.getEmitter().onTestRunComplete(results);

  const {testPathPatterns} = await new Promise<AllowedConfigOptions>(
    resolve => {
      plugin.run(makeGlobalConfig(), resolve);
    },
  );

  expect(
    new TestPathPatterns(testPathPatterns!)
      .toExecutor({rootDir: path.resolve('/project')})
      .isMatch(testFilePath),
  ).toBe(true);
});
