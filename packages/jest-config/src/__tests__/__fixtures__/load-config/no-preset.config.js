/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

module.exports = {
  globals: {nested: {value: 1}},
  projects: ['<rootDir>/a', {preset: './missing-preset.js'}],
  roots: ['<rootDir>/src', './lib'],
};
