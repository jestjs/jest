/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

'use strict';

jest.mock('timers/promises', () => jest.requireActual('timers/promises'));

const timersPromises = require('node:timers/promises');

test('keeps the real timers when the module is mocked with the built-in one', async () => {
  jest.useFakeTimers();

  await expect(timersPromises.setTimeout(1, 'value')).resolves.toBe('value');
});
