/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

function typed(value: string): string {
  return value;
}

function untested(value: string): string {
  return value;
}

typed('a' as string);
module.exports = {untested};
