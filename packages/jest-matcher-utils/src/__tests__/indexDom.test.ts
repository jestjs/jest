/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 * @jest-environment jsdom
 */

/// <reference lib="dom" />

import {stringify} from '../';

test('stringify() prints the state of a file', () => {
  expect(stringify([new File(['a'], 'a.png')])).toBe(
    '[File {"name": "a.png", "size": 1, "type": ""}]',
  );
});
