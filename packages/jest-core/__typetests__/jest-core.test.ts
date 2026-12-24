/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {expect, test} from 'tstyche';
import * as jestCore from '@jest/core';

test('does not expose declarations that are not exported', () => {
  expect(jestCore).type.toHaveProperty('createTestScheduler');
  expect(jestCore).type.not.toHaveProperty('TestScheduler');
});
