/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {createRequire} from 'node:module';
import * as JestGlobals from '@jest/globals';
import {expect, jest, test} from '@jest/globals';

jest.mock('../banana.cjs', () => [
  expect.any(String),
  JestGlobals.expect.any(Number),
]);

test('a mock factory uses `expect` from `@jest/globals` in an ES module', () => {
  const require = createRequire(import.meta.url);

  expect(['text', 1]).toEqual(require('../banana.cjs'));
});
