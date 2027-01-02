/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {ImportDurations} from '@jest/test-result';

// Bound before a test can mock it, as tests can share this object.
const now = performance.now.bind(performance);

export type Times = {
  /** Without the modules that loaded in the meantime. */
  selfTime: number;
  totalTime: number;
};

/** Measures how long each module takes to load, with and without its imports. */
export class ImportTimer {
  private readonly durations = new Map<string, ImportDurations[string]>();
  private readonly loading = new Set<string>();
  // Of the modules that the module being loaded has loaded so far.
  private nestedTime = 0;
  private incomplete = false;

  time<T>(modulePath: string, load: () => T): T {
    const endLoad = this.startLoad(modulePath);
    let count = 0;
    try {
      const result = load();
      count = 1;
      return result;
    } finally {
      this.add(modulePath, count, endLoad());
    }
  }

  /** Returns a function that ends the load. */
  startLoad(modulePath: string): () => Times {
    const endStep = this.startStep();
    // A module can load again while it loads, for example to create a mock.
    const isOutermost = !this.loading.has(modulePath);
    this.loading.add(modulePath);
    return () => {
      if (isOutermost) {
        this.loading.delete(modulePath);
      }
      return endStep();
    };
  }

  /** Like `startLoad`, for a part of the work. */
  startStep(): () => Times {
    const outerNestedTime = this.nestedTime;
    this.nestedTime = 0;
    const start = now();
    return () => {
      const totalTime = now() - start;
      const selfTime = totalTime - this.nestedTime;
      this.nestedTime = outerNestedTime + totalTime;
      return {selfTime, totalTime};
    };
  }

  add(modulePath: string, count: number, {selfTime, totalTime}: Times): void {
    const duration = this.durations.get(modulePath) ?? {
      count: 0,
      selfTime: 0,
      totalTime: 0,
    };
    duration.count += count;
    duration.selfTime += selfTime;
    // The outer load of the same module includes this time already.
    if (!this.loading.has(modulePath)) {
      duration.totalTime += totalTime;
    }
    this.durations.set(modulePath, duration);
  }

  has(modulePath: string): boolean {
    return this.durations.has(modulePath);
  }

  /** Counts the time of a step for the module being loaded. */
  addToLoading(time: number): void {
    this.nestedTime -= time;
  }

  markIncomplete(): void {
    this.incomplete = true;
  }

  /** Whether modules are missing because they loaded asynchronously. */
  isIncomplete(): boolean {
    return this.incomplete;
  }

  getDurations(): ImportDurations {
    return Object.fromEntries(this.durations);
  }
}
