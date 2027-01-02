/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {skipSuiteOnJasmine} from '@jest/test-utils';
import runJest, {json as runWithJson} from '../runJest';

skipSuiteOnJasmine();

describe('fake timers that a test turns on', () => {
  test('end with the test', () => {
    const result = runJest('fake-timers/end-with-test', [
      'inTest',
      'topLevel',
      'concurrent',
    ]);
    expect(result.stderr).toContain('Test Suites: 3 passed, 3 total');
    expect(result.exitCode).toBe(0);
  });

  test('end with a test that fails, and before it is retried', () => {
    const {json} = runWithJson('fake-timers/end-with-test', ['failure']);
    const [failed, next] = json.testResults[0].assertionResults;

    expect(failed.invocations).toBe(2);
    expect(failed.retryReasons).toEqual([
      expect.stringContaining('failed with fake timers on'),
    ]);
    expect(failed.failureMessages).toEqual([
      expect.stringContaining('failed with fake timers on'),
    ]);
    expect(next.status).toBe('passed');
  });
});
