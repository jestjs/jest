/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import describeModules from '@app/describe';

export default () => {
  console.log(describeModules('hook.mjs'));
};
