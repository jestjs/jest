/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import exit from 'exit-x';

// With stdout or stderr redirected to a file, `exit` returns before it ends the
// process, so the caller must not run on.
export default function exitAndWait(code: number): Promise<never> {
  return new Promise(() => exit(code));
}
