/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {isMainThread} from 'node:worker_threads';

/**
 * Whether a debugger can be connected to this thread. Node doesn't tell worker
 * threads, so for them the answer is always yes.
 */
export default function mayHaveDebugger(): boolean {
  if (!isMainThread) {
    return true;
  }
  // Node can be built without the inspector, and then the module can't be loaded.
  return (
    process.features.inspector &&
    (require('node:inspector') as typeof import('node:inspector')).url() !==
      undefined
  );
}
