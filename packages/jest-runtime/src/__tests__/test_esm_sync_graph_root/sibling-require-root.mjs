/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {token} from './sibling-esm.mjs';
import {tokenFromCjs} from './requires-sibling-esm.cjs';

export const sameInstance = token === tokenFromCjs;
export const evaluations = globalThis.__siblingEsmEvals;
