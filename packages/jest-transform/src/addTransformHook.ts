/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {registerHooks} from 'node:module';
import * as path from 'node:path';
import {fileURLToPath} from 'node:url';
import {compileFunction} from 'node:vm';

type TransformHookOptions = {
  extensions: ReadonlyArray<string>;
  shouldTransform: (filename: string) => boolean;
  transform: (code: string, filename: string) => string;
};

// Node never compiles these as JavaScript, so there is no code to transform.
const NON_JAVASCRIPT_EXTENSIONS = new Set(['.json', '.node', '.wasm']);

function isCommonJS(code: string): boolean {
  try {
    compileFunction(code, [
      'exports',
      'require',
      'module',
      '__filename',
      '__dirname',
    ]);
    return true;
  } catch {
    return false;
  }
}

/**
 * Transforms everything loaded by `require`, and CommonJS loaded by `import`,
 * until the returned function is called. ES modules loaded by `import` are left
 * alone, since transformers are asked for CommonJS here.
 */
export default function addTransformHook({
  extensions,
  shouldTransform,
  transform,
}: TransformHookOptions): () => void {
  // When Jest itself runs inside a Jest test, `jest-runtime` already transforms
  // what is loaded, and its `registerHooks` throws.
  if ('jest-symbol-do-not-touch' in globalThis) {
    // eslint-disable-next-line @typescript-eslint/no-empty-function
    return () => {};
  }

  const hookedExtensions = new Set(
    extensions.filter(extension => !NON_JAVASCRIPT_EXTENSIONS.has(extension)),
  );

  const hooks = registerHooks({
    load(url, context, nextLoad) {
      const loaded = nextLoad(url, context);

      if (!url.startsWith('file:') || loaded.source == null) {
        return loaded;
      }

      const isRequire = context.conditions.includes('require');
      if (!isRequire && loaded.format?.startsWith('commonjs') !== true) {
        return loaded;
      }

      const filename = fileURLToPath(url);
      if (
        !hookedExtensions.has(path.extname(filename)) ||
        !shouldTransform(filename)
      ) {
        return loaded;
      }

      const code = transform(
        typeof loaded.source === 'string'
          ? loaded.source
          : new TextDecoder().decode(loaded.source),
        filename,
      );

      return {
        ...loaded,
        // Node derived the format from the original file and its `package.json`,
        // but e.g. Babel emits CommonJS for a file in a `type: module` package.
        format: isCommonJS(code) ? 'commonjs' : 'module',
        source: code,
      };
    },
  });

  return () => hooks.deregister();
}
