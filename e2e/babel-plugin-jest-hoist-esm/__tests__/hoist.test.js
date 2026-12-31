/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {createRequire} from 'node:module';
import {expect, jest, test} from '@jest/globals';

jest.mock('../banana.cjs', () => 'mocked banana');

test('a hoisted call works in an ES module', () => {
  const require = createRequire(import.meta.url);

  expect(require('../banana.cjs')).toBe('mocked banana');
});
