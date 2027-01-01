/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

function inBoth(value) {
  if (value === 'child') {
    return 'from the child';
  }
  return 'from the test';
}

module.exports = inBoth;

if (process.argv[2] === 'child') {
  inBoth('child');
}
