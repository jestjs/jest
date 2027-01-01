/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

module.exports = {
  id: 'preset-id',
  moduleNameMapper: {
    '^only-preset$': '<rootDir>/preset-module.js',
    '^shared$': '<rootDir>/preset-module.js',
  },
  setupFiles: ['<rootDir>/preset-setup.js'],
  testEnvironment: 'jsdom',
  testMatch: ['**/*.preset.js'],
  transform: {
    '\\.only-preset$': '<rootDir>/preset-transform.js',
    '\\.shared$': '<rootDir>/preset-transform.js',
  },
};
