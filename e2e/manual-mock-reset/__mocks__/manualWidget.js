/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

'use strict';

exports.foo = jest.fn(() => 'original');
exports.bar = jest.fn().mockReturnValue('bar-original');

function Greeter() {}
Greeter.prototype.greet = jest.fn(() => 'proto-original');
exports.Greeter = Greeter;

exports.branch = jest.fn(() => 'default');
exports.declaredBranch = exports.branch
  .whenCalledWith('declared')
  .mockReturnValue('declared-original');
