/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

const {_extensions: extensions} = require('node:module');

let calls = 0;
const originalJavaScriptLoader = extensions['.js'];

for (const extension of ['.js', '.ts']) {
  const originalLoader = extensions[extension] ?? originalJavaScriptLoader;
  extensions[extension] = (module, filename) => {
    calls++;
    originalLoader(module, filename);
  };
}

require('./extensionless');

module.exports = () => {
  console.log(`own require hook calls: ${calls}`);
};
