/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

const Module = require('node:module');
const path = require('node:path');

const babelJestDirectory =
  path.resolve(__dirname, '../../../packages/babel-jest') + path.sep;
const resolveFilename = Module._resolveFilename;

Module._resolveFilename = function (request, parent, ...rest) {
  if (
    request === '@babel/core' &&
    parent?.filename?.startsWith(babelJestDirectory)
  ) {
    const error = new Error(`Cannot find module '${request}'`);
    error.code = 'MODULE_NOT_FOUND';
    throw error;
  }

  return resolveFilename.call(this, request, parent, ...rest);
};
