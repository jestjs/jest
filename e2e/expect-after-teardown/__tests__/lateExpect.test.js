/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
'use strict';

// Not part of a test, so no test waits for it or fails because of it.
const promise = new Promise(resolve => setTimeout(resolve, 500, 1));
// eslint-disable-next-line jest/valid-expect
expect(promise).resolves.toBe(1);

test('passes', () => {});
