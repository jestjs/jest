/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {threadId} from 'node:worker_threads';
import * as fs from 'graceful-fs';

let writes = 0;

/**
 * We use this instead of the `write-file-atomic` package because the transform
 * cache writes thousands of small files, and that package does work for each one
 * that a cache does not need: it resolves the real path, copies the mode and
 * owner of the old file, and adds and removes a process exit handler.
 */
export default function writeFileAtomic(filePath: string, data: string): void {
  // Worker threads share a `process.pid`, so it alone does not make the name of
  // the temporary file unique.
  const temporaryPath = `${filePath}.${process.pid}.${threadId}.${++writes}`;

  try {
    fs.writeFileSync(temporaryPath, data);
    fs.renameSync(temporaryPath, filePath);
  } catch (error) {
    try {
      fs.rmSync(temporaryPath, {force: true});
    } catch {
      // The caller needs the original error, not one from the cleanup.
    }
    throw error;
  }
}
