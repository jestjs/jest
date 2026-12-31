/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import pi from './pi.mts';

type Callback = (error?: unknown, result?: number) => void;

export function loadTest(callback: Callback) {
  callback(null, pi());
}

export function empty(callback: Callback) {
  // Do nothing.
  callback();
}
