/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

const error = new Error('setup file failed');

if (process.env.CIRCULAR_CAUSE) {
  error.cause = error;
}

if (process.env.ASYNC_ERROR) {
  module.exports = async () => {
    throw error;
  };
} else {
  throw error;
}
