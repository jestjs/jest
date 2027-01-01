/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

module.exports = {
  moduleNameMapper: {
    '^only-user$': '<rootDir>/user-module.js',
    '^shared$': '<rootDir>/user-module.js',
  },
  preset: './preset.js',
  setupFiles: ['<rootDir>/setup.js'],
  testEnvironment: undefined,
  testMatch: ['**/*.user.js'],
  transform: {
    '\\.only-user$': '<rootDir>/user-transform.js',
    '\\.shared$': '<rootDir>/user-transform.js',
  },
};
