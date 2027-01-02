/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

globalThis.__throwingSiblingEsmEvals =
  (globalThis.__throwingSiblingEsmEvals ?? 0) + 1;

throw new Error('throwing-sibling boom');
