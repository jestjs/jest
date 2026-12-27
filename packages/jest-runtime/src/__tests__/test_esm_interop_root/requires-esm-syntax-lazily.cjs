/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

jest.mock('mocked-with-esm-syntax');
jest.mock('mocked-with-esm-syntax-in-cjs/index.cjs');

exports.createdRequire = () =>
  require('module').createRequire(__filename)('esm-no-marker');
exports.require = () => require('esm-no-marker');
exports.requireActual = () => jest.requireActual('esm-no-marker');
exports.requireCjsMock = () =>
  require('mocked-with-esm-syntax-in-cjs/index.cjs');
exports.requireMock = () => require('mocked-with-esm-syntax');
