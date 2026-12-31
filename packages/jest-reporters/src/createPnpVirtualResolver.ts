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
export default function createPnpVirtualResolver(
  rootDir: string,
): (filePath: string) => string {
  if (!process.versions.pnp) {
    return filePath => filePath;
  }

  // `resolveVirtual` gives the same result in every project. Looking up the API
  // of each file instead would throw for files that several projects contain.
  const {findPnpApi} = nativeModule as PnpModule;
  const api = findPnpApi?.(rootDir) ?? findPnpApi?.(process.cwd());
  const realPaths = new Map<string, string>();

  return filePath => {
    let realPath = realPaths.get(filePath);
    if (realPath === undefined) {
      realPath = api?.resolveVirtual?.(filePath) ?? filePath;
      realPaths.set(filePath, realPath);
    }
    return realPath;
  };
}
