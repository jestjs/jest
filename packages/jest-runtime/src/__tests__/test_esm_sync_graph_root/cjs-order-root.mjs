/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import './cjs-order-x.mjs';
import './cjs-order-b.cjs';
import './cjs-order-y.mjs';

export const order = globalThis.__cjsOrder;
