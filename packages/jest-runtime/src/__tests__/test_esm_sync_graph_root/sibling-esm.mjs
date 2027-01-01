/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

globalThis.__siblingEsmEvals = (globalThis.__siblingEsmEvals ?? 0) + 1;

export const token = {kind: 'sibling-esm'};
