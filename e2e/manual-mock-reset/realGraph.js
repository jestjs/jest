/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

'use strict';

const {jest: jestObject} = require('@jest/globals');

const deep = {};
let cursor = deep;
for (let depth = 0; depth < 20_000; depth++) {
  cursor.next = {};
  cursor = cursor.next;
}
exports.deep = deep;
exports.ordinary = jestObject.fn(() => 'real-module-original');
