/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {isMainThread} from 'node:worker_threads';
import * as fs from 'graceful-fs';

const POLL_INTERVAL_MS = 0.4;
// Long enough for a typical transform. When a worker dies and leaves its claim
// behind, or is just slow, the others stop waiting and do the work themselves.
const MAX_WAIT_MS = 50;

const sleepCell = new Int32Array(new SharedArrayBuffer(4));
// Tests share `performance` with Jest, and a mocked clock might never advance.
const now = performance.now.bind(performance);

/** Without other workers to share with, a claim would only cost time. */
export const isWorker = !isMainThread || process.send !== undefined;

const getClaimPath = (cachePath: string) => `${cachePath}.claim`;

/**
 * Workers that start together load the same modules in step, so with an empty
 * cache each of them would transform every file. The first to create the claim
 * does the work while the others wait for the cache file.
 *
 * The claim is only a hint. Losing it, or removing one that another process
 * made after the cache was cleared, costs at most a repeated transform.
 *
 * Returns `false` when another worker has the claim, or it can't be created.
 */
export function tryClaim(cachePath: string): boolean {
  try {
    fs.closeSync(fs.openSync(getClaimPath(cachePath), 'wx'));
    return true;
  } catch {
    return false;
  }
}

/** Never throws: a claim left behind costs the next run one wait. */
export function releaseClaim(cachePath: string): void {
  try {
    fs.rmSync(getClaimPath(cachePath), {force: true});
  } catch {}
}

/** Blocks, since `require()` is synchronous. */
export function waitForClaimedFile<T>(
  cachePath: string,
  read: () => T | null,
): T | null {
  const claimPath = getClaimPath(cachePath);
  const deadline = now() + MAX_WAIT_MS;
  while (now() < deadline) {
    Atomics.wait(sleepCell, 0, 0, POLL_INTERVAL_MS);
    if (!fs.existsSync(claimPath)) {
      return read();
    }
  }
  return null;
}
