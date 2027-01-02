/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {CjsLoader, type CjsLoaderOptions} from './CjsLoader';
import type {ImportTimer} from './ImportTimer';

/**
 * Measures the modules that it loads. It's a class of its own because more work
 * in `CjsLoader` would use more of the stack for each nested module, also when
 * nothing is measured.
 */
export class TimedCjsLoader extends CjsLoader {
  private readonly importTimer: ImportTimer;

  constructor(options: CjsLoaderOptions, importTimer: ImportTimer) {
    super({
      ...options,
      requireEsm: <T>(...args: Parameters<CjsLoaderOptions['requireEsm']>) => {
        const [modulePath] = args;
        // Unlike `loadModule`, this is also called for loaded modules.
        return options.registries.getEsmRequireCacheEntry(modulePath)
          ? options.requireEsm<T>(...args)
          : importTimer.time(modulePath, () => options.requireEsm<T>(...args));
      },
    });
    this.importTimer = importTimer;
  }

  override loadModule(...args: Parameters<CjsLoader['loadModule']>): void {
    const modulePath = args[3];
    if (args[4]?.isInternalModule) {
      super.loadModule(...args);
    } else {
      this.importTimer.time(modulePath, () => super.loadModule(...args));
    }
  }
}
