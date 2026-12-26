/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {threadId} from 'node:worker_threads';
import * as fs from 'graceful-fs';

let writes = 0;

// Worker threads share a `process.pid`, so it alone does not make the name of
// the temporary file unique.
export default function writeFileAtomic(filePath: string, data: string): void {
  const temporaryPath = `${filePath}.${process.pid}.${threadId}.${++writes}`;

  try {
    fs.writeFileSync(temporaryPath, data);
    fs.renameSync(temporaryPath, filePath);
  } catch (error) {
    fs.rmSync(temporaryPath, {force: true});
    throw error;
  }
}
