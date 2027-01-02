/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {answer} from '../esm/index.mjs';

test('imports ES modules', () => {
  expect(answer).toBe(42);
});
