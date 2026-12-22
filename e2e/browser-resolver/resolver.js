/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

'use strict';

const browserResolve = require('browser-resolve');

module.exports = (path, options) => {
  try {
    return browserResolve.sync(path, options);
  } catch {
    // `browser-resolve` does not support package `exports`
    return options.defaultResolver(path, options);
  }
};
