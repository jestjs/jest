/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {expect, test} from '@jest/globals';
import user from '../src/user.js';

test('uses the mock of an imported module', () => {
  expect(user()).toBe('mocked user');
});
