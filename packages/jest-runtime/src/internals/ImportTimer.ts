/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {ImportDurations} from '@jest/test-result';

// Bound before a test can mock it, as tests can share this object.
const now = performance.now.bind(performance);

/** Measures how long each module takes to load, with and without its imports. */
export class ImportTimer {
  private readonly durations = new Map<string, ImportDurations[string]>();
  // Of the modules that the module being loaded has loaded so far.
  private nestedTime = 0;

  time<T>(modulePath: string, load: () => T): T {
    const outerNestedTime = this.nestedTime;
    this.nestedTime = 0;
    let count = 0;
    const start = now();

    try {
      const result = load();
      count = 1;
      return result;
    } finally {
      const totalTime = now() - start;
      const previous = this.durations.get(modulePath);
      this.durations.set(modulePath, {
        count: (previous?.count ?? 0) + count,
        selfTime: (previous?.selfTime ?? 0) + totalTime - this.nestedTime,
        totalTime: (previous?.totalTime ?? 0) + totalTime,
      });
      this.nestedTime = outerNestedTime + totalTime;
    }
  }

  getDurations(): ImportDurations {
    return Object.fromEntries(this.durations);
  }
}
