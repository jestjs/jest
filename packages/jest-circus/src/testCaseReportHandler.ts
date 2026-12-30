/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {TestFileEvent} from '@jest/test-result';
import type {Circus} from '@jest/types';
import {willCurrentTestRetry} from './testExecutionContext';
import {
  createTestCaseStartInfo,
  makeSingleTestResult,
  parseSingleTestResult,
} from './utils';

const testCaseReportHandler =
  (
    testPath: string,
    sendMessageToJest: TestFileEvent,
    formatRetryError: (error: Error) => string,
  ) =>
  (event: Circus.Event, state: Circus.State): void => {
    switch (event.name) {
      case 'test_started': {
        const testCaseStartInfo = createTestCaseStartInfo(event.test);
        sendMessageToJest('test-case-start', [testPath, testCaseStartInfo]);
        break;
      }
      case 'test_todo':
      case 'test_done': {
        const testResult = makeSingleTestResult(event.test);
        const testCaseResult = parseSingleTestResult(
          testResult,
          formatRetryError,
        );
        testCaseResult.willRetry = willCurrentTestRetry(event.test, state);
        sendMessageToJest('test-case-result', [testPath, testCaseResult]);
        break;
      }
    }
  };

export default testCaseReportHandler;
