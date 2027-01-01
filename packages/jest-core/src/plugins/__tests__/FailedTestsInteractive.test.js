/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import {TestPathPatterns} from '@jest/pattern';
import {escapePathForRegex} from 'jest-regex-util';
import {JestHook} from 'jest-watcher';
import FailedTestsInteractivePlugin from '../FailedTestsInteractive';

describe('FailedTestsInteractive', () => {
  it('returns usage info when failing tests are present', () => {
    expect(new FailedTestsInteractivePlugin({}).getUsageInfo()).toBeNull();

    const mockUpdate = jest.fn();
    const activateablePlugin = new FailedTestsInteractivePlugin({});
    const testAggregate = {
      snapshot: {},
      testResults: [
        {
          testFilePath: '/tmp/mock-path',
          testResults: [{fullName: 'test-name', status: 'failed'}],
        },
      ],
    };
    let mockCallback;

    activateablePlugin.apply({
      onTestRunComplete: callback => {
        mockCallback = callback;
      },
    });

    mockCallback(testAggregate);
    activateablePlugin.run(null, mockUpdate);

    expect(activateablePlugin.getUsageInfo()).toEqual({
      key: 'i',
      prompt: 'run failing tests interactively',
    });
    expect(mockUpdate).toHaveBeenCalledWith({
      mode: 'watch',
      testNamePattern: `^${testAggregate.testResults[0].testResults[0].fullName}$`,
      testPathPatterns: [
        escapePathForRegex(testAggregate.testResults[0].testFilePath),
      ],
    });
  });

  describe('special characters', () => {
    const getConfigForFailure = (testFilePath, fullName) => {
      const updateConfigAndRun = jest.fn();
      const plugin = new FailedTestsInteractivePlugin({});
      const hooks = new JestHook();
      plugin.apply(hooks.getSubscriber());
      hooks.getEmitter().onTestRunComplete({
        snapshot: {},
        testResults: [
          {testFilePath, testResults: [{fullName, status: 'failed'}]},
        ],
      });
      plugin.run(null, updateConfigAndRun);

      return updateConfigAndRun.mock.lastCall[0];
    };

    it('selects a file with special characters in its path', () => {
      const testFilePath = path.resolve('/project/[id].test.js');

      const {testPathPatterns} = getConfigForFailure(testFilePath, 'fails');

      expect(
        new TestPathPatterns(testPathPatterns)
          .toExecutor({rootDir: path.resolve('/project')})
          .isMatch(testFilePath),
      ).toBe(true);
    });

    it('selects a test with special characters in its name', () => {
      const {testNamePattern} = getConfigForFailure(
        path.resolve('/project/a.test.js'),
        'adds (1)',
      );

      expect('adds (1)').toMatch(new RegExp(testNamePattern, 'i'));
    });
  });
});
