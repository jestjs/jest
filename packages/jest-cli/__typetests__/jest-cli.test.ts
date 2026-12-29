/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {expect, test} from 'tstyche';
import type {Options} from 'yargs';
import {yargsOptions} from 'jest-cli';

test('yargsOptions', () => {
  // Other tools pass them to `yargs`.
  expect(yargsOptions).type.toBeAssignableTo<{[key: string]: Options}>();
});
