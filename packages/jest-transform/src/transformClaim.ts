/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as fs from 'graceful-fs';

const POLL_INTERVAL_MS = 0.4;
// Long enough for a typical transform. When a worker dies and leaves its claim
// behind, or is just slow, the others stop waiting and do the work themselves.
const MAX_WAIT_MS = 50;

const sleepCell = new Int32Array(new SharedArrayBuffer(4));

/**
 * Workers that start together load the same modules in step, so with an empty
 * cache each of them would transform every file. The first to create the claim
 * does the work, and the claim then becomes the cache file.
 */
export class TransformClaim {
  private constructor(
    private readonly claimPath: string,
    private descriptor: number | null,
  ) {}

  /** `null` when another worker has the claim, or it can't be created. */
  static tryCreate(cachePath: string): TransformClaim | null {
    const claimPath = `${cachePath}.claim`;
    try {
      return new TransformClaim(claimPath, fs.openSync(claimPath, 'wx'));
    } catch {
      return null;
    }
  }

  /** Publishes the result. Afterwards `release` has nothing left to do. */
  writeTo(cachePath: string, data: string): void {
    try {
      fs.writeFileSync(this.descriptor!, data);
      this.close();
      fs.renameSync(this.claimPath, cachePath);
    } catch (error) {
      this.discard();
      throw error;
    }
  }

  release(): void {
    if (this.descriptor !== null) {
      this.discard();
    }
  }

  /**
   * Never throws: the caller has a result to return or an error to report, and
   * a claim left behind costs the next run one wait.
   */
  private discard(): void {
    try {
      // Windows can't remove a file that is still open.
      if (this.descriptor !== null) {
        this.close();
      }
      fs.rmSync(this.claimPath, {force: true});
    } catch {}
  }

  private close(): void {
    const descriptor = this.descriptor!;
    this.descriptor = null;
    fs.closeSync(descriptor);
  }
}

/** Blocks, since `require()` is synchronous. */
export function waitForClaimedFile<T>(
  cachePath: string,
  read: () => T | null,
): T | null {
  const claimPath = `${cachePath}.claim`;
  const deadline = performance.now() + MAX_WAIT_MS;
  while (performance.now() < deadline) {
    Atomics.wait(sleepCell, 0, 0, POLL_INTERVAL_MS);
    if (!fs.existsSync(claimPath)) {
      return read();
    }
  }
  return null;
}
