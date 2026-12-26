/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as fs from 'graceful-fs';

interface InternalSource {
  modifiedTime: number;
  source: string;
}

// Jest's own modules load again in every test file, so their sources live as
// long as the worker. The modification time covers a file edited in watch mode.
const internalSources = new Map<string, InternalSource>();

export class FileCache {
  private readonly strings: Map<string, string>;
  private readonly buffers = new Map<string, Buffer<ArrayBuffer>>();

  constructor(cacheFS: Map<string, string>) {
    this.strings = cacheFS;
  }

  readFile(filename: string): string {
    let source = this.strings.get(filename);
    if (source === undefined) {
      source = fs.readFileSync(filename, 'utf8');
      this.strings.set(filename, source);
    }
    return source;
  }

  readInternalFile(filename: string): string {
    // Taken before the read, so a write that lands in between leaves an entry
    // the next call sees as stale.
    const modifiedTime = fs.statSync(filename).mtimeMs;
    const cached = internalSources.get(filename);
    if (cached?.modifiedTime === modifiedTime) return cached.source;

    const source = fs.readFileSync(filename, 'utf8');
    internalSources.set(filename, {modifiedTime, source});
    return source;
  }

  readFileBuffer(filename: string): Buffer<ArrayBuffer> {
    let source = this.buffers.get(filename);
    if (!source) {
      source = fs.readFileSync(filename);
      this.buffers.set(filename, source);
    }
    return source;
  }

  clear(): void {
    this.strings.clear();
    this.buffers.clear();
  }
}
