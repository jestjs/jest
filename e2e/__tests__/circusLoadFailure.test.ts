/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {skipSuiteOnJasmine} from '@jest/test-utils';
import runJest from '../runJest';

skipSuiteOnJasmine();

test('removes its process error listeners when a test file throws while loading', () => {
  const {exitCode, stdout} = runJest('circus-load-failure', ['--runInBand']);

  expect(exitCode).toBe(1);
  expect(stdout).toContain('uncaughtException: 0');
  expect(stdout).toContain('unhandledRejection: 0');
  expect(stdout).toContain('rejectionHandled: 0');
});
