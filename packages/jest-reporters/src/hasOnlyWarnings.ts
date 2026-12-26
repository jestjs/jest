/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {TestResult} from '@jest/test-result';

export default function hasOnlyWarnings(result: TestResult): boolean {
  return Boolean(
    result.numWarnTests && !result.numFailingTests && !result.testExecError,
  );
}
