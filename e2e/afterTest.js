/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
'use strict';

const {jest: jestApi} = require('@jest/globals');

// A zero-delay timer can now run before teardown. For tests of the
// post-teardown diagnostics, wait for the environment to be gone first.
module.exports = function afterTest(callback) {
  if (
    process.env.AFTER_TEARDOWN === 'true' &&
    !jestApi.isEnvironmentTornDown()
  ) {
    setTimeout(afterTest, 0, callback);
  } else {
    setTimeout(callback, 0);
  }
};
