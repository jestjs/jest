/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

export const exportNames = Object.keys(
  await import('./unmarked-esm-import-meta-tla.js'),
);
