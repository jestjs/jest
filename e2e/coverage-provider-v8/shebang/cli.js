#!/usr/bin/env -S node --enable-source-maps --no-warnings
/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

function covered() {
  return 'covered';
}

function uncovered() {
  const value = 'uncovered';
  return value;
}

module.exports = {covered, uncovered};
