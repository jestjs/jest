/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

'use strict';

exports.foo = () => 'real';
exports.bar = () => 'real-bar';

exports.Greeter = class Greeter {
  greet() {
    return 'real-greet';
  }
};
exports.branch = () => 'real-branch';
exports.declaredBranch = () => 'real-declared';
