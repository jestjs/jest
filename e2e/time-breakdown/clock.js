/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// Moves the clock of Jest itself, so that the times in the test are exact.
const {now} = Date;
let offset = 0;
Date.now = () => now() + offset;

module.exports = milliseconds => {
  offset += milliseconds;
};
