/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {fileURLToPath, pathToFileURL} from 'node:url';
import {fromComment} from 'convert-source-map';
import {existsSync, readFileSync, statSync} from 'graceful-fs';
import type {SourceMapFileReader} from './types';

// A scheme needs at least two characters before the colon, so a Windows drive
// letter is not mistaken for one.
const ABSOLUTE_URI_REGEXP = /^[a-z][\w+\-.]+:/i;

function toPath(url: string): string {
  if (!url.startsWith('file:')) {
    return url;
  }

  try {
    return fileURLToPath(url);
  } catch {
    return url;
  }
}

// A resource named by a scheme other than `file:` — `data:`,
// `node:internal/…`, `webpack:///…` — cannot be read off disk.
function isOnDisk(urlOrPath: string): boolean {
  return !ABSOLUTE_URI_REGEXP.test(urlOrPath) || urlOrPath.startsWith('file:');
}

export const nodeFileReader: SourceMapFileReader = {
  modifiedTime(urlOrPath) {
    if (!isOnDisk(urlOrPath)) {
      return null;
    }

    try {
      return (
        statSync(toPath(urlOrPath), {throwIfNoEntry: false})?.mtimeMs ?? null
      );
    } catch {
      return null;
    }
  },
  read(urlOrPath) {
    if (urlOrPath.startsWith('data:')) {
      try {
        // Reads both the base64 and the URI encoding the spec allows. Takes a
        // whole comment rather than the URL on its own.
        return fromComment(`//# sourceMappingURL=${urlOrPath}`).toObject();
      } catch {
        return null;
      }
    }

    if (!isOnDisk(urlOrPath)) {
      return null;
    }

    const filePath = toPath(urlOrPath);

    try {
      return existsSync(filePath) ? readFileSync(filePath, 'utf8') : null;
    } catch {
      return null;
    }
  },
  toPath,
  toUrl(pathOrUrl) {
    return ABSOLUTE_URI_REGEXP.test(pathOrUrl)
      ? pathOrUrl
      : pathToFileURL(pathOrUrl).href;
  },
};
