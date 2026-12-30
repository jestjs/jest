/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// `mocks/user.js` mocks `src/user.js`.
module.exports = {
  modulePathForConsistencyCheck: '/app/src/example.js',
  resolveMockPath: modulePath => modulePath.replace('/src/', '/mocks/'),
  resolveModulePath: mockPath => mockPath.replace('/mocks/', '/src/'),
};
