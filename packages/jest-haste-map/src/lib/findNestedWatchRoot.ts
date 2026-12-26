/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import * as fs from 'graceful-fs';

type NestedWatchRoot = {
  relativePath: string;
  root: string;
};

/**
 * `watch-project` answers with an enclosing root that is already watched, even
 * when the project has its own `.watchmanconfig` and that root ignores it.
 */
export function findNestedWatchRoot(
  watchRoot: string,
  relativePath: string | undefined,
): NestedWatchRoot | undefined {
  const segments = relativePath ? relativePath.split('/') : [];

  for (let depth = segments.length; depth > 0; depth--) {
    const root = path.join(watchRoot, ...segments.slice(0, depth));
    if (fs.existsSync(path.join(root, '.watchmanconfig'))) {
      return {relativePath: segments.slice(depth).join('/'), root};
    }
  }

  return undefined;
}
