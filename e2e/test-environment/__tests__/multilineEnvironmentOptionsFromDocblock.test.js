/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 * @jest-environment jsdom
 * @jest-environment-options {
 *   "url": "https://jestjs.io/",
 *   "userAgent": "Custom Agent"
 * }
 */
'use strict';

test('use options that span several lines of the docblock', () => {
  expect(globalThis.location.href).toBe('https://jestjs.io/');
  expect(globalThis.navigator.userAgent).toBe('Custom Agent');
});
