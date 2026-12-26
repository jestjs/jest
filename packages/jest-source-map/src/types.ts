/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {SectionedSourceMapInput} from '@jridgewell/trace-mapping';

/** Transformed file path to the map file written for it. */
export type SourceMapRegistry = ReadonlyMap<string, string>;

/** A stack frame, with the property names `util.getCallSites()` uses. */
export interface CallSite {
  /** One-based. */
  columnNumber: number;
  functionName: string;
  /** One-based. */
  lineNumber: number;
  scriptName: string;
}

/** The platform's mapping between file names, URLs and bytes. */
export interface SourceMapFileReader {
  /**
   * When the file was last written, in milliseconds. `null` for anything that
   * is not a file on disk.
   */
  modifiedTime(urlOrPath: string): number | null;
  /**
   * Takes anything the platform uses to name a file. Returns the file's text,
   * or an already-parsed map for a URL that carries one inline.
   */
  read(urlOrPath: string): SectionedSourceMapInput | null;
  /** Anything that is not a `file:` href is returned unchanged. */
  toPath(url: string): string;
  /** Anything that already names a scheme is returned unchanged. */
  toUrl(pathOrUrl: string): string;
}
