/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import nativeModule from 'node:module';

type PnpModule = typeof nativeModule & {
  findPnpApi?: (path: string) => {
    resolveVirtual?: (path: string) => string | null;
  } | null;
};

// Yarn PnP loads a workspace that has peer dependencies from virtual paths, so
// one file can have several paths.
export default function resolvePnpVirtual(filePath: string): string {
  if (!process.versions.pnp) {
    return filePath;
  }

  try {
    return (
      (nativeModule as PnpModule)
        .findPnpApi?.(filePath)
        ?.resolveVirtual?.(filePath) ?? filePath
    );
  } catch {
    // Yarn throws if several projects contain the file
    return filePath;
  }
}
