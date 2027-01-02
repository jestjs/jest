/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {siblingToken} from './shared-sibling-esm.mjs';
import {fromA} from './requires-shared-sibling-a.cjs';
import {fromB} from './requires-shared-sibling-b.cjs';

export const sameInstance = siblingToken === fromA && siblingToken === fromB;
export const sameCjsDep =
  siblingToken.cjsDepToken === fromA.cjsDepToken &&
  siblingToken.cjsDepToken === fromB.cjsDepToken;
export const counts = {
  cjsA: globalThis.__requiresSharedSiblingAEvals,
  cjsB: globalThis.__requiresSharedSiblingBEvals,
  cjsDep: globalThis.__sharedSiblingCjsDepEvals,
  sibling: globalThis.__sharedSiblingEsmEvals,
};
