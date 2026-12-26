/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import * as fs from 'graceful-fs';
import Resolver, {type ResolveModuleConfig} from 'jest-resolve';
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
  private readonly cjsCache = new Map<string, string>();
  private readonly esmCache = new Map<string, string>();
  private readonly internalCache = new Map<string, string>();
  private readonly manualMockCache = new Map<string, string | null>();
  private readonly cjsMockModuleCache = new Map<string, string | null>();
  private readonly esmMockModuleCache = new Map<string, string | null>();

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
  // The .cjs extension is explicitly CommonJS on its own; the package `type`
  // field governs only .js files.
  isExplicitlyCommonjs(modulePath: string): boolean {
    const extension = path.extname(modulePath);
    if (extension === '.cjs') {
      return true;
    }
    return (
      extension === '.js' && Resolver.unstable_isExplicitlyCommonjs(modulePath)
    );
  }

  resolveCjs(from: string, to: string | undefined): string {
    if (!to) return from;
    return this.resolveCached(from, to, this.cjsCache, this.cjsResolveOptions);
  }

  // For what Jest's own modules load: the user's `resolver` is written for
  // their code, and may not handle Jest's dependencies.
  resolveInternal(from: string, to: string | undefined): string {
    if (!to) return from;
    return this.resolveCached(
      from,
      to,
      this.internalCache,
      this.internalResolveOptions,
    );
  }

  resolveEsm(from: string, to: string | undefined): string {
    if (!to) return from;
    return this.resolveCached(from, to, this.esmCache, this.esmResolveOptions);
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
    return this.getMockModuleCached(
      from,
      moduleName,
      this.cjsMockModuleCache,
      this.cjsResolveOptions,
    );
  }

  getEsmMockModule(from: string, moduleName: string): string | null {
    return this.getMockModuleCached(
      from,
      moduleName,
      this.esmMockModuleCache,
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
  // name. Covers three shapes:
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
    const sibling = path.join(
      path.dirname(modulePath),
      '__mocks__',
      path.basename(modulePath),
    );
    return fs.existsSync(sibling) ? sibling : null;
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
    this.cjsCache.clear();
    this.esmCache.clear();
    this.internalCache.clear();
    this.manualMockCache.clear();
    this.cjsMockModuleCache.clear();
    this.esmMockModuleCache.clear();
  }

  // The resolver tries every `moduleNameMapper` pattern on each call, and
  // `require()` asks before it looks in the module registry.
  private getMockModuleCached(
    from: string,
    moduleName: string,
    cache: Map<string, string | null>,
    resolveOptions: ResolveModuleConfig,
  ): string | null {
    const key = `${from}\0${moduleName}`;
    let mockModule = cache.get(key);
    if (mockModule === undefined) {
      mockModule = this.resolver.getMockModule(
        from,
        moduleName,
        resolveOptions,
      );
      cache.set(key, mockModule);
    }
    return mockModule;
  }

  private resolveCached(
    from: string,
    to: string,
    cache: Map<string, string>,
    resolveOptions: ResolveModuleConfig,
  ): string {
    const key = `${from}\0${to}`;
    const cached = cache.get(key);
    if (cached !== undefined) return cached;
    const resolved = this.resolver.resolveModule(from, to, resolveOptions);
    cache.set(key, resolved);
    return resolved;
  }
}
