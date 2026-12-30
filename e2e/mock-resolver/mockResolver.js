/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// The example in docs/Configuration.md
const path = require('node:path');

const sources = path.join(__dirname, 'src', path.sep);
const sourceMocks = path.join(__dirname, 'tests/mocks/src', path.sep);
const packageMocks = path.join(__dirname, 'tests/mocks/packages', path.sep);

/** @type {import('jest-util').MockResolver} */
module.exports = {
  modulePathForConsistencyCheck: path.join(sources, 'example.js'),

  resolveMockPath: modulePath => modulePath.replace(sources, sourceMocks),

  resolveModulePath: mockPath =>
    mockPath.startsWith(packageMocks)
      ? path.relative(packageMocks, mockPath).replace(/\.\w+$/, '')
      : mockPath.replace(sourceMocks, sources),
};
