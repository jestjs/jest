/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

'use strict';

const {setTimeout} = require('timers/promises');

beforeEach(() => {
  expect.hasAssertions();
});

test.concurrent('no assertions', async () => {
  await setTimeout(50);
});

test.concurrent('ok sibling', async () => {
  expect(1).toBe(1);
});
