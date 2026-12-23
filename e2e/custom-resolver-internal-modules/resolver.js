/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

const path = require('node:path');

module.exports = (name, options) => {
  if (path.relative(__dirname, options.basedir).startsWith('..')) {
    throw new Error(`Unexpected request for ${name} from ${options.basedir}`);
  }

  if (name === 'expect') {
    return path.join(__dirname, 'custom-expect.js');
  }

  return options.defaultResolver(name, options);
};
