/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 * @jest-environment-options {"userAgent": "custom-agent"}
 */
/* global navigator */
'use strict';

test('uses the configured user agent', () => {
  expect(navigator.userAgent).toBe('custom-agent');
});
