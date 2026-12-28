/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

const dependency = require('dependency');
const packageWithDependency = require('package-with-dependency');

module.exports = name =>
  `${name}: own code got ${dependency}, package got ${packageWithDependency}`;
