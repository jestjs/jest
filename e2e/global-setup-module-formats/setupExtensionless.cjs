/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

const path = require('node:path');
const helper = require('./extensionless');

module.exports = () => {
  console.log(path.basename(require.resolve('./extensionless')), helper);
};
