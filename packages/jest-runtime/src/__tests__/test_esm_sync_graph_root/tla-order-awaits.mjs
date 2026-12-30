/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

(globalThis.__tlaOrder ??= []).push('before await');
await Promise.resolve();
globalThis.__tlaOrder.push('after await');
