/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

const path = require('node:path');

const sourceDirectory = path.join(__dirname, 'src');
const mockDirectory = path.join(__dirname, 'mocks');
const packageMockDirectory = path.join(mockDirectory, 'packages');

const isInside = (directory, file) => file.startsWith(directory + path.sep);

module.exports = {
  modulePathForConsistencyCheck: path.join(sourceDirectory, 'example.js'),

  resolveMockPath: modulePath =>
    isInside(sourceDirectory, modulePath)
      ? path.join(mockDirectory, path.relative(sourceDirectory, modulePath))
      : null,

  resolveModulePath(mockPath) {
    if (isInside(packageMockDirectory, mockPath)) {
      return path.basename(mockPath, '.js');
    }
    return isInside(mockDirectory, mockPath)
      ? path.join(sourceDirectory, path.relative(mockDirectory, mockPath))
      : null;
  },
};
