/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
module.exports = class NoShardingSequencer {
  shard(tests) {
    return [[...tests].sort((a, b) => a.path.localeCompare(b.path))[2]];
  }
  sort(tests) {
    return tests;
  }
};
