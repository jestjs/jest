/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import * as fs from 'graceful-fs';
import Resolver, {
  type ModuleLookups,
  type ResolveModuleConfig,
} from 'jest-resolve';
import {supportsSyncEvaluate} from './nodeCapabilities';

export const isWasm = (modulePath: string): boolean =>
  modulePath.endsWith('.wasm');

export class Resolution {
  private readonly resolver: Resolver;
  private readonly cjsConditions: ReadonlyArray<string>;
  private readonly esmConditions: ReadonlyArray<string>;
  // One long-lived, frozen object per condition set - the resolver memoizes
  // its cache-key serialization on options-object identity.
  private readonly cjsResolveOptions: ResolveModuleConfig;
  private readonly esmResolveOptions: ResolveModuleConfig;
  private readonly internalResolveOptions: ResolveModuleConfig;
  private readonly extensionsToTreatAsEsm: ReadonlyArray<string>;
  private readonly manualMockCache = new Map<string, string | null>();
  private readonly pathsResolvedForCjs = new Map<string, Set<string>>();
  private cjsLookups: ModuleLookups;
  private esmLookups: ModuleLookups;
  private internalLookups: ModuleLookups;

  constructor(
    resolver: Resolver,
    envExportConditions: ReadonlyArray<string> | undefined,
    extensionsToTreatAsEsm: ReadonlyArray<string>,
  ) {
    this.resolver = resolver;
    this.cjsConditions = [
      ...new Set([
        'require',
        // Node only offers `module-sync` to `require()` when it can load ESM
        // that way. Claiming it otherwise resolves dual packages to their ESM
        // entry point, which we then cannot execute.
        ...(supportsSyncEvaluate ? ['module-sync'] : []),
        // Environments that declare their own export conditions decide whether
        // `node` applies (jest-environment-node does, jsdom does not).
        ...(envExportConditions === undefined ? ['node'] : []),
        'default',
        ...(envExportConditions ?? []),
      ]),
    ];
    this.esmConditions = [
      ...new Set([
        'import',
        'module-sync',
        'default',
        ...(envExportConditions ?? []),
      ]),
    ];
    this.cjsResolveOptions = Object.freeze({conditions: this.cjsConditions});
    this.esmResolveOptions = Object.freeze({conditions: this.esmConditions});
    this.internalResolveOptions = Object.freeze({
      conditions: this.cjsConditions,
      skipCustomResolver: true,
    });
    this.extensionsToTreatAsEsm = extensionsToTreatAsEsm;
    this.cjsLookups = resolver.getModuleLookups(this.cjsResolveOptions);
    this.esmLookups = resolver.getModuleLookups(this.esmResolveOptions);
    this.internalLookups = resolver.getModuleLookups(
      this.internalResolveOptions,
    );
  }

  shouldLoadAsEsm(modulePath: string): boolean {
    return (
      isWasm(modulePath) ||
      Resolver.unstable_shouldLoadAsEsm(
        modulePath,
        this.extensionsToTreatAsEsm as Array<string>,
      )
    );
  }

  // Package `type` governs only files whose extension leaves the format
  // open - `.mjs` and configured ESM extensions are ESM regardless.
  // The .cjs and .cts extensions are explicitly CommonJS on their own; the
  // package `type` field governs only .js files.
  isExplicitlyCommonjs(modulePath: string): boolean {
    const extension = path.extname(modulePath);
    if (extension === '.cjs' || extension === '.cts') {
      return true;
    }
    return (
      extension === '.js' && Resolver.unstable_isExplicitlyCommonjs(modulePath)
    );
  }

  resolveCjs(from: string, to: string | undefined): string {
    if (!to) return from;
    if (this.isResolvedForCjs(from, to)) return to;
    return this.resolveCached(
      from,
      to,
      this.cjsLookups,
      this.cjsResolveOptions,
    );
  }

  // `modulePath` is what an import from `from` resolved to. `require` gets
  // that path as its request, and would resolve it and look for its mocks with
  // `moduleNameMapper` applied a second time.
  markResolvedForCjs(from: string, modulePath: string): void {
    let paths = this.pathsResolvedForCjs.get(from);
    if (paths === undefined) {
      paths = new Set();
      this.pathsResolvedForCjs.set(from, paths);
    }
    paths.add(modulePath);
  }

  isResolvedForCjs(from: string, moduleName: string): boolean {
    return this.pathsResolvedForCjs.get(from)?.has(moduleName) === true;
  }

  // For what Jest's own modules load: the user's `resolver` is written for
  // their code, and may not handle Jest's dependencies.
  resolveInternal(from: string, to: string | undefined): string {
    if (!to) return from;
    return this.resolveCached(
      from,
      to,
      this.internalLookups,
      this.internalResolveOptions,
    );
  }

  resolveEsm(from: string, to: string | undefined): string {
    if (!to) return from;
    return this.resolveCached(
      from,
      to,
      this.esmLookups,
      this.esmResolveOptions,
    );
  }

  resolveEsmAsync(from: string, to: string | undefined): Promise<string> {
    if (!to) return Promise.resolve(from);
    return this.resolver.resolveModuleAsync(from, to, this.esmResolveOptions);
  }

  getCjsModuleId(
    virtualMocks: Map<string, boolean>,
    from: string,
    moduleName?: string,
  ): string {
    if (moduleName && this.isResolvedForCjs(from, moduleName)) {
      return this.resolver.getModuleID(
        virtualMocks,
        moduleName,
        undefined,
        this.cjsResolveOptions,
      );
    }
    return this.resolver.getModuleID(
      virtualMocks,
      from,
      moduleName,
      this.cjsResolveOptions,
    );
  }

  getEsmModuleId(
    virtualMocks: Map<string, boolean>,
    from: string,
    moduleName?: string,
  ): string {
    return this.resolver.getModuleID(
      virtualMocks,
      from,
      moduleName,
      this.esmResolveOptions,
    );
  }

  getEsmModuleIdAsync(
    virtualMocks: Map<string, boolean>,
    from: string,
    moduleName?: string,
  ): Promise<string> {
    return this.resolver.getModuleIDAsync(
      virtualMocks,
      from,
      moduleName,
      this.esmResolveOptions,
    );
  }

  getCjsMockModule(from: string, moduleName: string): string | null {
    if (this.isResolvedForCjs(from, moduleName)) return null;
    return this.getMockModuleCached(
      from,
      moduleName,
      this.cjsLookups,
      this.cjsResolveOptions,
    );
  }

  getEsmMockModule(from: string, moduleName: string): string | null {
    return this.getMockModuleCached(
      from,
      moduleName,
      this.esmLookups,
      this.esmResolveOptions,
    );
  }

  getEsmMockModuleAsync(
    from: string,
    moduleName: string,
  ): Promise<string | null> {
    return this.resolver.getMockModuleAsync(
      from,
      moduleName,
      this.esmResolveOptions,
    );
  }

  // Resolves the manual mock module path from a (potentially aliased) module
  // name. The locations below are the defaults, a `mockResolver` can choose
  // others. Covers three shapes:
  //
  // A. Core module specifier i.e. ['fs', 'node:fs']:
  //    Normalize then check for a root manual mock '<rootDir>/__mocks__/'.
  //
  // B. Node module specifier i.e. ['jest', 'react']:
  //    Look for root manual mock.
  //
  // C. Relative/Absolute path:
  //    If the actual module file has a __mocks__ dir sitting immediately next
  //    to it, look to see if there is a manual mock for this file.
  //
  //      subDir1/my_module.js
  //      subDir1/__mocks__/my_module.js
  //      subDir2/my_module.js
  //      subDir2/__mocks__/my_module.js
  //
  //    Where some other module does a relative require into each of the
  //    respective subDir{1,2} directories and expects a manual mock
  //    corresponding to that particular my_module.js file.
  findManualMock(from: string, moduleName: string): string | null {
    return this.findManualMockCached(from, moduleName, 'cjs', undefined);
  }

  // The ESM variant resolves the root-name mock and the sibling directory
  // with import conditions; a caller that already resolved the target passes
  // it so the sibling lookup matches the file the mock replaces.
  findEsmManualMock(
    from: string,
    moduleName: string,
    resolvedPath?: string,
  ): string | null {
    return this.findManualMockCached(from, moduleName, 'esm', resolvedPath);
  }

  private findManualMockCached(
    from: string,
    moduleName: string,
    mode: 'cjs' | 'esm',
    resolvedPath: string | undefined,
  ): string | null {
    // Normalize core specifiers (`node:fs` → `fs`) before building the cache
    // key so the two forms share an entry instead of populating two.
    const canonicalName = this.isCoreModule(moduleName)
      ? this.normalizeCoreModuleSpecifier(moduleName)
      : moduleName;
    const cacheKey = `${mode}\0${from}\0${canonicalName}\0${resolvedPath ?? ''}`;
    let result = this.manualMockCache.get(cacheKey);
    if (result === undefined) {
      result = this.computeManualMock(from, canonicalName, mode, resolvedPath);
      this.manualMockCache.set(cacheKey, result);
    }
    return result;
  }

  private computeManualMock(
    from: string,
    moduleName: string,
    mode: 'cjs' | 'esm',
    resolvedPath: string | undefined,
  ): string | null {
    const getMockModule =
      mode === 'cjs'
        ? (name: string) => this.getCjsMockModule(from, name)
        : (name: string) => this.getEsmMockModule(from, name);

    if (this.isCoreModule(moduleName)) {
      return getMockModule(moduleName);
    }

    const rootMock = getMockModule(moduleName);
    if (rootMock) return rootMock;

    const modulePath =
      resolvedPath ??
      (mode === 'cjs'
        ? this.resolveCjs(from, moduleName)
        : this.resolveEsm(from, moduleName));
    const mockPath = this.resolver.resolveMockPath(modulePath);
    return mockPath !== null && fs.existsSync(mockPath) ? mockPath : null;
  }

  resolveCjsStub(
    from: string,
    moduleName: string,
    isInternal = false,
  ): string | null {
    return this.resolver.resolveStubModuleName(
      from,
      moduleName,
      isInternal ? this.internalResolveOptions : this.cjsResolveOptions,
    );
  }

  getModulePaths(from: string): Array<string> {
    return this.resolver.getModulePaths(from);
  }

  getGlobalPaths(moduleName?: string): Array<string> {
    return this.resolver.getGlobalPaths(moduleName);
  }

  isCoreModule(name: string): boolean {
    return this.resolver.isCoreModule(name);
  }

  normalizeCoreModuleSpecifier(name: string): string {
    return this.resolver.normalizeCoreModuleSpecifier(name);
  }

  getModule(name: string): string | null {
    return this.resolver.getModule(name);
  }

  getFixedMapping(moduleName: string): ReturnType<Resolver['getFixedMapping']> {
    return this.resolver.getFixedMapping(moduleName);
  }

  getModulePath(from: string, moduleName: string): string {
    return this.resolver.getModulePath(from, moduleName);
  }

  canResolveSync(): boolean {
    return this.resolver.canResolveSync();
  }

  hasDistinctAsyncResolver(): boolean {
    return this.resolver.hasDistinctAsyncResolver();
  }

  resolveCjsFromDirIfExists(
    dir: string,
    name: string,
    paths?: Array<string>,
    isInternal = false,
  ): string | null {
    return this.resolver.resolveModuleFromDirIfExists(dir, name, {
      ...(isInternal ? this.internalResolveOptions : this.cjsResolveOptions),
      paths,
    });
  }

  clear(): void {
    // Asked for again instead of emptied, since other test files may share them.
    this.cjsLookups = this.resolver.getModuleLookups(this.cjsResolveOptions);
    this.esmLookups = this.resolver.getModuleLookups(this.esmResolveOptions);
    this.internalLookups = this.resolver.getModuleLookups(
      this.internalResolveOptions,
    );
    this.manualMockCache.clear();
    this.pathsResolvedForCjs.clear();
  }

  // The resolver tries every `moduleNameMapper` pattern on each call, and
  // `require()` asks before it looks in the module registry.
  private getMockModuleCached(
    from: string,
    moduleName: string,
    {mocks}: ModuleLookups,
    resolveOptions: ResolveModuleConfig,
  ): string | null {
    let mockModule = mocks.get(from, moduleName);
    if (mockModule === undefined) {
      mockModule = this.resolver.getMockModule(
        from,
        moduleName,
        resolveOptions,
      );
      mocks.set(from, moduleName, mockModule);
    }
    return mockModule;
  }

  private resolveCached(
    from: string,
    to: string,
    {modules}: ModuleLookups,
    resolveOptions: ResolveModuleConfig,
  ): string {
    const cached = modules.get(from, to);
    if (cached !== undefined) return cached;
    const resolved = this.resolver.resolveModule(from, to, resolveOptions);
    modules.set(from, to, resolved);
    return resolved;
  }
}
