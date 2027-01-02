/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {skipSuiteOnJasmine} from '@jest/test-utils';
import runJest from '../runJest';

skipSuiteOnJasmine();

// Without cached timings, Jest does not fall back to running in band.
test.each([
  ['in band', ['--runInBand']],
  ['in workers', ['--maxWorkers=2', '--no-cache']],
])(
  'reports the test cases of a file in two projects with their own project %s',
  (_, args) => {
    const {exitCode, stdout} = runJest('reporter-test-case-project', args);

    expect(exitCode).toBe(0);
    const {onTestCaseResult, onTestCaseStart} = JSON.parse(
      stdout.split('\n').find(line => line.startsWith('{'))!,
    );
    expect(onTestCaseStart.toSorted()).toEqual(['first', 'second']);
    expect(onTestCaseResult.toSorted()).toEqual(['first', 'second']);
  },
);
