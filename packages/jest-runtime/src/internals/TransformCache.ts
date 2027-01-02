/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import stripBOM from 'strip-bom';
import type {SourceMapRegistry} from '@jest/source-map';
import type {
  CallerTransformOptions,
  ScriptTransformer,
  TransformResult,
  TransformationOptions,
} from '@jest/transform';
import type {FileCache} from './FileCache';

// Bound before a test can mock it, as tests can share this object.
const now = performance.now.bind(performance);

export interface TransformOptions extends Required<CallerTransformOptions> {
  isInternalModule: boolean;
}

export class TransformCache {
  private readonly scriptTransformer: ScriptTransformer;
  private readonly fileCache: FileCache;
  private readonly getFullTransformationOptions: (
    options: TransformOptions | undefined,
  ) => TransformationOptions;
  private readonly transforms = new Map<string, TransformResult>();
  private readonly mutex = new Map<string, Promise<void>>();
  private readonly sourceMaps = new Map<string, string>();
  private runningTransforms = 0;
  private transformStart = 0;
  private transformTime = 0;

  constructor(
    scriptTransformer: ScriptTransformer,
    fileCache: FileCache,
    getFullTransformationOptions: (
      options: TransformOptions | undefined,
    ) => TransformationOptions,
  ) {
    this.scriptTransformer = scriptTransformer;
    this.fileCache = fileCache;
    this.getFullTransformationOptions = getFullTransformationOptions;
  }

  // The transformer caches results for the life of the worker, and reads the
  // source into the shared `cacheFS` on a miss.
  transform(filename: string, options?: TransformOptions): string {
    if (options?.isInternalModule) {
      return this.fileCache.readInternalFile(filename);
    }

    const transformedFile = this.measure(() =>
      this.scriptTransformer.transform(
        filename,
        this.getFullTransformationOptions(options),
      ),
    );
    this.transforms.set(filename, transformedFile);
    if (transformedFile.sourceMapPath) {
      this.sourceMaps.set(filename, transformedFile.sourceMapPath);
    }
    return transformedFile.code;
  }

  async transformAsync(
    filename: string,
    options?: TransformOptions,
  ): Promise<string> {
    if (options?.isInternalModule) {
      return this.fileCache.readInternalFile(filename);
    }

    this.startMeasuring();
    let transformedFile: TransformResult;
    try {
      transformedFile = await this.scriptTransformer.transformAsync(
        filename,
        this.getFullTransformationOptions(options),
      );
    } finally {
      this.stopMeasuring();
    }
    this.transforms.set(filename, transformedFile);
    if (transformedFile.sourceMapPath) {
      this.sourceMaps.set(filename, transformedFile.sourceMapPath);
    }
    return transformedFile.code;
  }

  canTransformSync(filename: string): boolean {
    return this.scriptTransformer.canTransformSync(filename);
  }

  getCachedSource(filename: string): string | undefined {
    return this.transforms.get(filename)?.code;
  }

  // Reads + transforms a `.json` file's source, returning the transformed
  // text (still a string). Caller is responsible for `JSON.parse`-ing in the
  // appropriate realm.
  transformJson(filename: string, options?: TransformOptions): string {
    const source = stripBOM(this.fileCache.readFile(filename));
    return this.measure(() =>
      this.scriptTransformer.transformJson(
        filename,
        this.getFullTransformationOptions(options),
        source,
      ),
    );
  }

  /** The milliseconds spent on transforms so far, including cached ones. */
  getTransformTime(): number {
    return this.transformTime;
  }

  private measure<T>(transform: () => T): T {
    this.startMeasuring();
    try {
      return transform();
    } finally {
      this.stopMeasuring();
    }
  }

  // Async transforms can overlap, and that time counts only once.
  private startMeasuring(): void {
    if (this.runningTransforms++ === 0) {
      this.transformStart = now();
    }
  }

  private stopMeasuring(): void {
    if (--this.runningTransforms === 0) {
      this.transformTime += now() - this.transformStart;
    }
  }

  getEntries(): ReadonlyMap<string, TransformResult> {
    return this.transforms;
  }

  getSourceMaps(): SourceMapRegistry {
    return this.sourceMaps;
  }

  // Mutex deduplicates parallel `transformAsync`s of the same module across
  // concurrent `loadEsmModule` calls on the legacy async path. Goes away
  // once min-Node ≥ v24.9 makes that path obsolete.
  hasMutex(key: string): boolean {
    return this.mutex.has(key);
  }
  awaitMutex(key: string): Promise<void> | undefined {
    return this.mutex.get(key);
  }
  setMutex(key: string, promise: Promise<void>): void {
    this.mutex.set(key, promise);
  }
  clearMutex(key: string): void {
    this.mutex.delete(key);
  }

  // Source maps outlive both `resetModules` and `teardown`: a stack formatted
  // afterwards — a stray timer, a floating promise — has nowhere else to
  // resolve from, and the registry holds only path strings.
  clear(): void {
    this.transforms.clear();
    this.mutex.clear();
  }
}
