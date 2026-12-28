/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import './tla-cycle-member.mjs';

await Promise.resolve();
throw new Error('cycle failed');
