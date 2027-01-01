/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {Debugger, InspectorNotification, Session} from 'node:inspector';
import * as path from 'node:path';
import {fileURLToPath} from 'node:url';
import {CoverageInstrumenter, type V8Coverage} from 'collect-v8-coverage';
import type {V8CoverageResult} from '@jest/test-result';
import {
  type ShouldInstrumentOptions,
  type TransformResult,
  shouldInstrument,
} from '@jest/transform';
import type {Config} from '@jest/types';
import {globsToMatcher} from 'jest-util';
import {ChildProcessCoverage} from './ChildProcessCoverage';
import {isWasm} from './Resolution';
import type {TransformCache} from './TransformCache';

// `collect-v8-coverage` leaves its session out of its types.
type InstrumenterWithSession = CoverageInstrumenter & {
  readonly session: Session;
};

export class V8CoverageCollector {
  private readonly coverageOptions: ShouldInstrumentOptions;
  private readonly config: Config.ProjectConfig;
  private readonly transformCache: TransformCache;
  private readonly childProcessCoverage = new ChildProcessCoverage();
  private childProcessResult: V8CoverageResult = [];
  private instrumenter: InstrumenterWithSession | undefined;
  private readonly outerScriptIds = new Set<string>();
  private result: V8Coverage | undefined;
  private sources: Map<string, TransformResult> | undefined;

  constructor(
    coverageOptions: ShouldInstrumentOptions,
    config: Config.ProjectConfig,
    transformCache: TransformCache,
  ) {
    this.coverageOptions = coverageOptions;
    this.config = config;
    this.transformCache = transformCache;
  }

  async start(): Promise<void> {
    this.instrumenter = new CoverageInstrumenter() as InstrumenterWithSession;
    this.sources = new Map();
    this.outerScriptIds.clear();

    // Enabling the debugger announces every script that is already loaded, and
    // later ones as they load, e.g. from the `setup` of a custom environment.
    this.instrumenter.session.on(
      'Debugger.scriptParsed',
      this.recordOuterScript,
    );
    await this.instrumenter.startInstrumenting();
    this.childProcessCoverage.start();
  }

  private readonly recordOuterScript = ({
    params,
  }: InspectorNotification<Debugger.ScriptParsedEventDataType>): void => {
    const contextData = params.executionContextAuxData as
      {isDefault?: boolean} | undefined;
    // Tests run in a context of their own, never in the default one.
    if (contextData?.isDefault) {
      this.outerScriptIds.add(params.scriptId);
    }
  };

  async stop(): Promise<void> {
    if (!this.instrumenter || !this.sources) {
      throw new Error('You need to call `collectV8Coverage` first.');
    }
    this.instrumenter.session.off(
      'Debugger.scriptParsed',
      this.recordOuterScript,
    );
    this.childProcessResult = this.childProcessCoverage.stop(
      // With globs, tools outside the project need an explicit inclusion.
      this.createFileFilter(
        () => this.coverageOptions.collectCoverageFrom.length === 0,
      ),
    );
    this.result = await this.instrumenter.stopInstrumenting();
    this.addTransforms(this.sources);
  }

  removeChildProcessCoverage(): void {
    this.childProcessCoverage.cleanup();
  }

  // Snapshot transforms about to be cleared (e.g. by `resetModules`) so the
  // mapping from URL to transformed source survives across the reset.
  snapshotTransforms(): void {
    if (
      !this.coverageOptions.collectCoverage ||
      this.coverageOptions.coverageProvider !== 'v8' ||
      !this.sources
    ) {
      return;
    }
    this.addTransforms(this.sources);
  }

  private addTransforms(sources: Map<string, TransformResult>): void {
    for (const [filename, transform] of this.transformCache.getEntries()) {
      sources.set(filename, transform);
    }
  }

  getResult(): V8CoverageResult {
    if (!this.result || !this.sources) {
      throw new Error('You need to call `stopCollectingV8Coverage` first.');
    }
    const sources = this.sources;
    const shouldCollect = this.createFileFilter(filename =>
      sources.has(filename),
    );
    const testResult = this.result
      .filter(
        res =>
          res.url.startsWith('file://') &&
          !this.outerScriptIds.has(res.scriptId),
      )
      .map(res => ({...res, url: fileURLToPath(res.url)}))
      .filter(res => shouldCollect(res.url))
      .map(result => ({
        codeTransformResult: sources.get(result.url),
        result,
      }));
    return [...testResult, ...this.childProcessResult];
  }

  private createFileFilter(
    isLoaded: (filename: string) => boolean,
  ): (filename: string) => boolean {
    const {collectCoverageFrom, globalRootDir} = this.coverageOptions;
    const rootDir = globalRootDir ?? this.config.rootDir;
    // Exclusion-only globs implicitly match every script V8 reports, including
    // Jest itself. Seed the matcher with the root directory, which cannot match
    // an external file, so these scripts need an explicit inclusion.
    const matchesExternal =
      collectCoverageFrom.length > 0
        ? globsToMatcher(['.', ...collectCoverageFrom])
        : undefined;
    const rootPrefixes = [
      rootDir,
      ...(matchesExternal ? this.config.roots : []),
    ].map(root => path.join(root, path.sep));

    return filename =>
      // A wasm file runs as generated glue code that has no source to map to.
      !isWasm(filename) &&
      (rootPrefixes.some(prefix => filename.startsWith(prefix)) ||
        (matchesExternal !== undefined &&
          (isLoaded(filename) ||
            matchesExternal(path.relative(rootDir, filename))))) &&
      shouldInstrument(
        filename,
        this.coverageOptions,
        this.config,
        // The files to cover: only this one, and only if the test loaded it.
        isLoaded(filename) ? [filename] : [],
      );
  }

  reset(): void {
    this.sources?.clear();
    this.outerScriptIds.clear();
    this.result = undefined;
    this.childProcessResult = [];
    this.instrumenter = undefined;
  }
}
