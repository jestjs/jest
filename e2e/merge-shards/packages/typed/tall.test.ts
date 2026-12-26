/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {describeShape} from './shape';

declare const expect: any;
declare const test: any;

test('describes a tall shape', () => {
  expect(describeShape({height: 2, width: 1})).toBe('tall');
});
