/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import a from '../__test_modules__/a';
import {jest} from '@jest/globals';

jest.mock('../__test_modules__/a', () => jest.fn(() => 'from the factory'));

test('imported `jest` in the factory of a module that is imported first', () => {
  expect(a()).toBe('from the factory');
});
