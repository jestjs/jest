/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

const path = require('path');

// `Pear.mock.js` mocks `Pear.js`, and `packages/react.js` mocks `react`.
module.exports = {
  modulePathForConsistencyCheck: 'some/example.js',
  resolveMockPath: modulePath => modulePath.replace(/\.js$/, '.mock.js'),
  resolveModulePath(mockPath) {
    if (path.basename(path.dirname(mockPath)) === 'packages') {
      return path.basename(mockPath, '.js');
    }
    return mockPath.endsWith('.mock.js')
      ? mockPath.replace(/\.mock\.js$/, '.js')
      : null;
  },
};
