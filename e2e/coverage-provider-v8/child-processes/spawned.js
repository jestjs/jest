/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

function used() {
  return 'used';
}

function unused() {
  return 'unused';
}

process.exitCode = process.argv[2] === 'unused' ? unused() : 0;
used();
