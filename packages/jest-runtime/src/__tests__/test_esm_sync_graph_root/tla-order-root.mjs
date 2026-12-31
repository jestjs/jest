/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import './tla-order-first.mjs';
import './tla-order-awaits.mjs';
import './tla-order-last.mjs';

export const order = globalThis.__tlaOrder;
