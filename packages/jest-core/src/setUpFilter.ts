/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {Config} from '@jest/types';
import type {Filter} from './types';

// Filter may need to do an HTTP call or something similar to setup.
// We will wait on an async response from this before using the filter.
export default function setUpFilter(
  globalConfig: Config.GlobalConfig,
): Filter | undefined {
  if (!globalConfig.filter || globalConfig.skipFilter) {
    return undefined;
  }

  const rawFilter = require(globalConfig.filter);
  let filterSetupPromise: Promise<unknown | undefined> | undefined;
  if (rawFilter.setup) {
    // Wrap filter setup Promise to avoid "uncaught Promise" error.
    // If an error is returned, we surface it in the return value.
    filterSetupPromise = (async () => {
      try {
        await rawFilter.setup();
      } catch (error) {
        return error;
      }
      return undefined;
    })();
  }

  return async (testPaths: Array<string>) => {
    if (filterSetupPromise) {
      // Expect an undefined return value unless there was an error.
      const err = await filterSetupPromise;
      if (err) {
        throw err;
      }
    }
    return rawFilter(testPaths);
  };
}
