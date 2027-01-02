/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {CjsLoader, type CjsLoaderOptions} from './CjsLoader';
import type {ImportTimer} from './ImportTimer';
import type {TransformOptions} from './TransformCache';
import type {InitialModule, ModuleRegistry} from './moduleTypes';

/**
 * Measures the modules that it loads. It's a class of its own because more work
 * in `CjsLoader` would use more of the stack for each nested module, also when
 * nothing is measured.
 */
export class TimedCjsLoader extends CjsLoader {
  private readonly importTimer: ImportTimer;

  constructor(options: CjsLoaderOptions, importTimer: ImportTimer) {
    super(options);
    this.importTimer = importTimer;
  }

  override loadModule(
    localModule: InitialModule,
    from: string,
    moduleName: string | undefined,
    modulePath: string,
    options: TransformOptions | undefined,
    moduleRegistry: ModuleRegistry,
  ): void {
    const load = () =>
      super.loadModule(
        localModule,
        from,
        moduleName,
        modulePath,
        options,
        moduleRegistry,
      );
    if (options?.isInternalModule) {
      load();
    } else {
      this.importTimer.time(modulePath, load);
    }
  }
}
