/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {cjsDepToken} from './shared-sibling-cjs-dep.cjs';

globalThis.__sharedSiblingEsmEvals =
  (globalThis.__sharedSiblingEsmEvals ?? 0) + 1;

export const siblingToken = {cjsDepToken, kind: 'shared-sibling-esm'};
