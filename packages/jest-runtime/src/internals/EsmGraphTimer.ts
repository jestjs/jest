/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import type {Module as VMModule} from 'node:vm';
import {noop} from '../helpers';
import type {ImportTimer, Times} from './ImportTimer';

type Graph = ReadonlyMap<
  string,
  {
    /** The keys of the imported modules, in order. */
    deps?: Array<string>;
    module: VMModule;
  }
>;

type Visit = {
  cacheKey: string;
  /** Includes the imports of the imports. */
  importsTime: number;
  /** In reverse order. */
  remainingImports: Array<string>;
  /** Of imports without a path, such as core modules and mocks. */
  unlistedTime: number;
};

/** Measures each module of an ES module graph that loads synchronously. */
export class EsmGraphTimer {
  private readonly importTimer: ImportTimer;
  private readonly rootKey: string;
  private readonly rootPath: string;
  private readonly endRoot: () => Times;
  private readonly times = new Map<string, Times>();
  private readonly cjsPaths = new Map<string, string>();
  private readonly esmPaths = new Map<string, string>();
  private endCurrentStep: (() => void) | undefined;

  constructor(importTimer: ImportTimer, rootKey: string, rootPath: string) {
    this.importTimer = importTimer;
    this.rootKey = rootKey;
    this.rootPath = rootPath;
    this.endRoot = importTimer.startLoad(rootPath);
  }

  end(count: number): void {
    this.endStep();
    this.importTimer.add(this.rootPath, count, this.endRoot());
  }

  /** Ends without listing the root. */
  discard(): void {
    this.endStep();
    this.endRoot();
  }

  startEsmStep(cacheKey: string, modulePath: string): void {
    this.startStep(cacheKey);
    if (path.isAbsolute(modulePath)) {
      this.esmPaths.set(cacheKey, modulePath);
    }
  }

  /** The step ends when the next one starts. */
  startStep(cacheKey: string, cjsPath?: string): void {
    this.endStep();
    if (cjsPath !== undefined) {
      this.cjsPaths.set(cacheKey, cjsPath);
    }
    // All time of the root that is not measured here is its own.
    if (cacheKey === this.rootKey) return;
    const end = this.importTimer.startStep();
    this.endCurrentStep = () => {
      const {selfTime, totalTime} = end();
      const times = this.getTimes(cacheKey);
      this.times.set(cacheKey, {
        selfTime: times.selfTime + selfTime,
        totalTime: times.totalTime + totalTime,
      });
    };
  }

  endStep(): void {
    this.endCurrentStep?.();
    this.endCurrentStep = undefined;
  }

  /**
   * Evaluates every module but the root on its own, in the order in which
   * evaluating the root would. In an import cycle, that's only possible for the
   * first module, which then evaluates everything that is left below it.
   */
  evaluateImports(graph: Graph): void {
    const visited = new Set<string>();
    // Of the modules with imports that are still being visited.
    const depths = new Map<string, number>();
    const stack: Array<Visit> = [];
    const visit = (cacheKey: string) => {
      visited.add(cacheKey);
      depths.set(cacheKey, stack.length);
      stack.push({
        cacheKey,
        importsTime: 0,
        remainingImports: graph.get(cacheKey)!.deps?.toReversed() ?? [],
        unlistedTime: 0,
      });
    };
    let cycleDepth = Infinity;

    visit(this.rootKey);
    while (stack.length > 0) {
      const current = stack.at(-1)!;
      const nextKey = current.remainingImports.pop();
      if (nextKey !== undefined) {
        if (visited.has(nextKey)) {
          cycleDepth = Math.min(cycleDepth, depths.get(nextKey) ?? cycleDepth);
        } else {
          visit(nextKey);
        }
        continue;
      }

      stack.pop();
      depths.delete(current.cacheKey);
      const importer = stack.at(-1);
      if (!importer) {
        this.importTimer.addToLoading(current.unlistedTime);
        return;
      }

      const {module} = graph.get(current.cacheKey)!;
      const isNew = module.status === 'linked';
      if (stack.length <= cycleDepth) {
        cycleDepth = Infinity;
        if (isNew) {
          this.startStep(current.cacheKey);
          module.evaluate().catch(noop);
          this.endStep();
        }
        // The caller evaluates the root, which throws the same error.
        if (module.status === 'errored') return;
      }
      this.addTimes(current, importer, isNew);
    }
  }

  private addTimes(current: Visit, importer: Visit, isNew: boolean): void {
    const {cacheKey, importsTime, unlistedTime} = current;
    const times = this.getTimes(cacheKey);
    const selfTime = times.selfTime + unlistedTime;
    const totalTime = times.totalTime + importsTime;
    importer.importsTime += totalTime;

    const esmPath = this.esmPaths.get(cacheKey);
    const cjsPath = this.cjsPaths.get(cacheKey);
    if (esmPath !== undefined) {
      this.importTimer.add(esmPath, isNew ? 1 : 0, {selfTime, totalTime});
    } else if (cjsPath !== undefined && this.importTimer.has(cjsPath)) {
      // `TimedCjsLoader` has added the rest.
      this.importTimer.add(cjsPath, 0, {selfTime, totalTime: selfTime});
    } else {
      importer.unlistedTime += selfTime;
    }
  }

  private getTimes(cacheKey: string): Times {
    return this.times.get(cacheKey) ?? {selfTime: 0, totalTime: 0};
  }
}
