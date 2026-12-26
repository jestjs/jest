/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

throw new Error('cannot load', {
  cause: Object.assign(new Error('missing dependency'), {date: new Date(0)}),
});
