/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

require('./wait')(20);

module.exports = {
  print: () => 'never used',
  test: () => false,
};
