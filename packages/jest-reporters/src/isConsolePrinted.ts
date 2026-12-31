/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {Config} from '@jest/types';

/** With `verbose`, tests print their console output while they run. */
export default function isConsolePrinted(
  config: Config.ProjectConfig,
  globalConfig: Config.GlobalConfig,
): boolean {
  return (
    !globalConfig.mergeShards &&
    (config.verbose ?? globalConfig.verbose) === true
  );
}
