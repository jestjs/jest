/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {isBuiltin} from 'node:module';
import * as path from 'node:path';
import chalk from 'chalk';
import * as fs from 'graceful-fs';
import slash from 'slash';
import type {IModuleMap} from 'jest-haste-map';
import {requireOrImportModule, tryRealpath} from 'jest-util';
import ModuleNotFoundError from './ModuleNotFoundError';
import defaultResolver, {
  type AsyncResolver,
  type Resolver as ResolverInterface,
  type SyncResolver,
  baseResolver,
  defaultAsyncResolver,
} from './defaultResolver';
import {clearFsCache} from './fileWalkers';
import nodeModulesPaths, {GlobalPaths} from './nodeModulesPaths';
import shouldLoadAsEsm, {
  clearCachedLookups,
  isExplicitlyCommonjsPackage,
} from './shouldLoadAsEsm';
import type {ResolverConfig} from './types';

export type FindNodeModuleConfig = {
  basedir: string;
  conditions?: ReadonlyArray<string>;
  extensions?: ReadonlyArray<string>;
  moduleDirectory?: ReadonlyArray<string>;
  paths?: ReadonlyArray<string>;
  resolver?: string | null;
  rootDir?: string;
  throwIfNotFound?: boolean;
};

export type ResolveModuleConfig = {
  conditions?: ReadonlyArray<string>;
  /** Resolve with Jest's default resolver, even if `resolver` is configured. */
  skipCustomResolver?: boolean;
  skipNodeResolution?: boolean;
  paths?: ReadonlyArray<string>;
};

const NATIVE_PLATFORM = 'native';

// We might be inside a symlink.
const resolvedCwd = tryRealpath(process.cwd());
const {NODE_PATH} = process.env;
const nodePaths = NODE_PATH
  ? NODE_PATH.split(path.delimiter)
      .filter(Boolean)
      // The resolver expects absolute paths.
      .map(p => path.resolve(resolvedCwd, p))
  : undefined;

// Not on the instance, since a `Resolver` can outlive a watch run and mapped
// files may move in between.
let mappedModuleNameCaches = new WeakMap<Resolver, Map<string, string>>();

export default class Resolver {
  private readonly _options: ResolverConfig;
  private readonly _moduleMap: IModuleMap;
  private readonly _moduleIDCache: Map<string, string>;
  private readonly _moduleNameCache: Map<string, string>;
  private readonly _modulePathCache: Map<string, Array<string>>;
  private readonly _supportsNativePlatform: boolean;
  private readonly _extensions: Array<string>;
  private readonly _isCoreModuleCache: Map<string, boolean>;
  private readonly _moduleCasingWarnings: Array<string>;
  private readonly _reportedModuleCasing: Set<string>;
  private readonly _directoryEntries: Map<string, Set<string>>;
  private _canResolveSync: boolean | undefined;
  private _hasDistinctAsyncResolver: boolean | undefined;

  constructor(moduleMap: IModuleMap, options: ResolverConfig) {
    this._options = {
      defaultPlatform: options.defaultPlatform,
      extensions: options.extensions,
      hasCoreModules:
        options.hasCoreModules === undefined ? true : options.hasCoreModules,
      moduleDirectories: options.moduleDirectories || ['node_modules'],
      moduleNameMapper: options.moduleNameMapper,
      modulePaths: options.modulePaths,
      platforms: options.platforms,
      resolver: options.resolver,
      rootDir: options.rootDir,
    };
    this._supportsNativePlatform = options.platforms
      ? options.platforms.includes(NATIVE_PLATFORM)
      : false;
    this._moduleMap = moduleMap;
    this._moduleIDCache = new Map();
    this._moduleNameCache = new Map();
    this._modulePathCache = new Map();
    this._isCoreModuleCache = new Map();
    this._moduleCasingWarnings = [];
    this._reportedModuleCasing = new Set();
    this._directoryEntries = new Map();

    const configuredExtensions = this._options.extensions ?? [];
    const extensions = [...configuredExtensions];
    if (this._supportsNativePlatform) {
      extensions.unshift(
        ...configuredExtensions.map(ext => `.${NATIVE_PLATFORM}${ext}`),
      );
    }
    const defaultPlatform = this._options.defaultPlatform;
    if (defaultPlatform) {
      extensions.unshift(
        ...configuredExtensions.map(ext => `.${defaultPlatform}${ext}`),
      );
    }
    this._extensions = extensions;
  }

  static ModuleNotFoundError = ModuleNotFoundError;

  static tryCastModuleNotFoundError(
    error: unknown,
  ): ModuleNotFoundError | null {
    if (error instanceof ModuleNotFoundError) {
      return error;
    }

    const casted = error as ModuleNotFoundError;
    if (casted.code === 'MODULE_NOT_FOUND') {
      return ModuleNotFoundError.duckType(casted);
    }

    return null;
  }

  static clearDefaultResolverCache(): void {
    clearFsCache();
    clearCachedLookups();
    mappedModuleNameCaches = new WeakMap();
  }

  static findNodeModule(
    path: string,
    options: FindNodeModuleConfig,
  ): string | null {
    const resolverModule = loadResolver(options.resolver);
    let resolver: SyncResolver = defaultResolver;

    if (typeof resolverModule === 'function') {
      resolver = resolverModule;
    } else if (typeof resolverModule.sync === 'function') {
      resolver = resolverModule.sync;
    }

    const paths = options.paths;
    // we always wanna throw if it's an internal import
    const throwOnMiss = options.throwIfNotFound || path.startsWith('#');

    const resolverOptions = {
      basedir: options.basedir,
      conditions: options.conditions,
      defaultAsyncResolver,
      defaultResolver,
      extensions: options.extensions,
      moduleDirectory: options.moduleDirectory,
      paths: paths ? [...(nodePaths || []), ...paths] : nodePaths,
      rootDir: options.rootDir,
    };

    try {
      // A swallowed miss doesn't need the Error the throwing contract builds.
      if (resolver === defaultResolver && !throwOnMiss) {
        return baseResolver(path, resolverOptions).path ?? null;
      }

      return resolver(path, resolverOptions);
    } catch (error) {
      if (throwOnMiss) {
        throw error;
      }
    }
    return null;
  }

  static async findNodeModuleAsync(
    path: string,
    options: FindNodeModuleConfig,
  ): Promise<string | null> {
    const resolverModule = loadResolver(options.resolver);
    // Without a custom resolver this is the sync `defaultResolver`, and
    // resolution stays sync from here: awaiting one resolution per module
    // costs about 6x more per specifier, and the sync entry points
    // (`require`, `require(esm)`, the sync ESM graph walker) cannot await at
    // all. Node made `import.meta.resolve` sync for the same reasons.
    const isDefaultResolver = resolverModule === defaultResolver;
    let resolver: ResolverInterface = defaultAsyncResolver;

    if (typeof resolverModule === 'function') {
      resolver = resolverModule;
    } else if (
      typeof resolverModule.async === 'function' ||
      typeof resolverModule.sync === 'function'
    ) {
      const asyncOrSync = resolverModule.async || resolverModule.sync;

      if (asyncOrSync == null) {
        throw new Error(`Unable to load resolver at ${options.resolver}`);
      }

      resolver = asyncOrSync;
    }

    const paths = options.paths;
    // we always wanna throw if it's an internal import
    const throwOnMiss = options.throwIfNotFound || path.startsWith('#');

    const resolverOptions = {
      basedir: options.basedir,
      conditions: options.conditions,
      defaultAsyncResolver,
      defaultResolver,
      extensions: options.extensions,
      moduleDirectory: options.moduleDirectory,
      paths: paths ? [...(nodePaths || []), ...paths] : nodePaths,
      rootDir: options.rootDir,
    };

    try {
      // A swallowed miss doesn't need the Error the throwing contract builds.
      if (isDefaultResolver && !throwOnMiss) {
        return baseResolver(path, resolverOptions).path ?? null;
      }

      return await resolver(path, resolverOptions);
    } catch (error: unknown) {
      if (throwOnMiss) {
        throw error;
      }
    }
    return null;
  }

  // unstable as it should be replaced by https://github.com/nodejs/modules/issues/393, and we don't want people to use it
  static unstable_shouldLoadAsEsm = shouldLoadAsEsm;

  static unstable_isExplicitlyCommonjs = isExplicitlyCommonjsPackage;

  resolveModuleFromDirIfExists(
    dirname: string,
    moduleName: string,
    options?: ResolveModuleConfig,
  ): string | null {
    const {extensions, key, moduleDirectory, paths, skipResolution} =
      this._prepareForResolution(dirname, moduleName, options);
    const resolver = this._getCustomResolver(options);

    // 1. If we have already resolved this module for this directory name,
    // return a value from the cache.
    const cacheResult = this._moduleNameCache.get(key);
    if (cacheResult) {
      return cacheResult;
    }

    // 2. Check if the module is a haste module.
    let module = this.getModule(moduleName);
    if (module) {
      this._moduleNameCache.set(key, module);
      return module;
    }

    // 3. Check if the module is a node module and resolve it based on
    // the node module resolution algorithm. If skipNodeResolution is given we
    // ignore all modules that look like node modules (ie. are not relative
    // requires). This enables us to speed up resolution when we build a
    // dependency graph because we don't have to look at modules that may not
    // exist and aren't mocked.
    const resolveNodeModule = (name: string, throwIfNotFound = false) => {
      // Only skip default resolver
      if (!resolver && this.isCoreModule(name)) {
        return name;
      }

      return Resolver.findNodeModule(name, {
        basedir: dirname,
        conditions: options?.conditions,
        extensions,
        moduleDirectory,
        paths,
        resolver,
        rootDir: this._options.rootDir,
        throwIfNotFound,
      });
    };

    if (!skipResolution) {
      module = resolveNodeModule(moduleName, Boolean(process.versions.pnp));

      if (module) {
        this._moduleNameCache.set(key, module);
        return module;
      }
    }

    // 4. Resolve "haste packages" which are `package.json` files outside of
    // `node_modules` folders anywhere in the file system.
    try {
      const hasteModulePath = this._getHasteModulePath(moduleName);
      if (hasteModulePath) {
        // try resolving with custom resolver first to support extensions,
        // then fallback to require.resolve
        const resolvedModule =
          resolveNodeModule(hasteModulePath) ||
          require.resolve(hasteModulePath);
        this._moduleNameCache.set(key, resolvedModule);
        return resolvedModule;
      }
    } catch {}

    return null;
  }

  async resolveModuleFromDirIfExistsAsync(
    dirname: string,
    moduleName: string,
    options?: ResolveModuleConfig,
  ): Promise<string | null> {
    const {extensions, key, moduleDirectory, paths, skipResolution} =
      this._prepareForResolution(dirname, moduleName, options);
    const resolver = this._getCustomResolver(options);

    // 1. If we have already resolved this module for this directory name,
    // return a value from the cache.
    const cacheResult = this._moduleNameCache.get(key);
    if (cacheResult) {
      return cacheResult;
    }

    // 2. Check if the module is a haste module.
    let module = this.getModule(moduleName);
    if (module) {
      this._moduleNameCache.set(key, module);
      return module;
    }

    // 3. Check if the module is a node module and resolve it based on
    // the node module resolution algorithm. If skipNodeResolution is given we
    // ignore all modules that look like node modules (ie. are not relative
    // requires). This enables us to speed up resolution when we build a
    // dependency graph because we don't have to look at modules that may not
    // exist and aren't mocked.
    const resolveNodeModule = async (name: string, throwIfNotFound = false) => {
      // Only skip default resolver
      if (!resolver && this.isCoreModule(name)) {
        return name;
      }

      return Resolver.findNodeModuleAsync(name, {
        basedir: dirname,
        conditions: options?.conditions,
        extensions,
        moduleDirectory,
        paths,
        resolver,
        rootDir: this._options.rootDir,
        throwIfNotFound,
      });
    };

    if (!skipResolution) {
      module = await resolveNodeModule(
        moduleName,
        Boolean(process.versions.pnp),
      );

      if (module) {
        this._moduleNameCache.set(key, module);
        return module;
      }
    }

    // 4. Resolve "haste packages" which are `package.json` files outside of
    // `node_modules` folders anywhere in the file system.
    try {
      const hasteModulePath = this._getHasteModulePath(moduleName);
      if (hasteModulePath) {
        // try resolving with custom resolver first to support extensions,
        // then fallback to require.resolve
        const resolvedModule =
          (await resolveNodeModule(hasteModulePath)) ||
          // QUESTION: should this be async?
          require.resolve(hasteModulePath);
        this._moduleNameCache.set(key, resolvedModule);
        return resolvedModule;
      }
    } catch {}

    return null;
  }

  // True when synchronous module resolution is available with the configured
  // resolver. False when a user has configured a resolver that only exports
  // an `async` hook - in that case `findNodeModule` silently falls back to
  // the default resolver, which will not honor the user's mappings, so
  // callers that need correctness should defer to the async API.
  //
  // The contract is "plain function or `.sync` hook = sync"; an `async
  // function` in either slot is a user-side contract violation we don't
  // defend against here.
  //
  // Memoized: the resolver config is immutable per-`Resolver`. A throwing
  // `loadResolver` (malformed user resolver) is treated as `false` so
  // callers route to the async path, which will surface the actual error.
  canResolveSync(): boolean {
    if (this._canResolveSync != null) return this._canResolveSync;
    let result: boolean;
    try {
      const resolverModule = loadResolver(this._options.resolver);
      result =
        typeof resolverModule === 'function' ||
        typeof resolverModule.sync === 'function';
    } catch {
      result = false;
    }
    this._canResolveSync = result;
    return result;
  }

  // True when the configured resolver exports an `async` hook next to its
  // sync interface. The two hooks may resolve differently, so a sync
  // resolution failure is not authoritative for callers that can retry
  // through the async API.
  hasDistinctAsyncResolver(): boolean {
    if (this._hasDistinctAsyncResolver != null) {
      return this._hasDistinctAsyncResolver;
    }
    let result: boolean;
    try {
      const resolverModule = loadResolver(this._options.resolver);
      result =
        typeof resolverModule !== 'function' &&
        typeof resolverModule.async === 'function' &&
        typeof resolverModule.sync === 'function';
    } catch {
      result = false;
    }
    this._hasDistinctAsyncResolver = result;
    return result;
  }

  resolveModule(
    from: string,
    moduleName: string,
    options?: ResolveModuleConfig,
  ): string {
    const dirname = path.dirname(from);
    const module =
      this.resolveStubModuleName(from, moduleName, options) ||
      this.resolveModuleFromDirIfExists(dirname, moduleName, options);
    if (module) {
      this._checkModuleCasing(moduleName, module);
      return module;
    }

    // 5. Throw an error if the module could not be found. `resolve.sync` only
    // produces an error based on the dirname but we have the actual current
    // module name available.
    this._throwModNotFoundError(from, moduleName);
  }

  async resolveModuleAsync(
    from: string,
    moduleName: string,
    options?: ResolveModuleConfig,
  ): Promise<string> {
    const dirname = path.dirname(from);
    const module =
      (await this.resolveStubModuleNameAsync(from, moduleName, options)) ||
      (await this.resolveModuleFromDirIfExistsAsync(
        dirname,
        moduleName,
        options,
      ));

    if (module) {
      this._checkModuleCasing(moduleName, module);
      return module;
    }

    // 5. Throw an error if the module could not be found. `resolve` only
    // produces an error based on the dirname but we have the actual current
    // module name available.
    this._throwModNotFoundError(from, moduleName);
  }

  /**
   * Drains the case-only mismatches collected since the last call. The resolver
   * is the only place that sees both the requested and the resolved specifier,
   * but it has no access to the test's console, so `jest-runtime` drains these
   * and forwards them to the test, where the user can actually see them.
   */
  getModuleCasingWarnings(): Array<string> {
    return this._moduleCasingWarnings.splice(0);
  }

  /**
   * _prepareForResolution is shared between the sync and async module resolution
   * methods, to try to keep them as DRY as possible.
   */
  private _prepareForResolution(
    dirname: string,
    moduleName: string,
    options?: ResolveModuleConfig,
  ) {
    const paths = options?.paths || this._options.modulePaths;
    const moduleDirectory = this._options.moduleDirectories;
    const key =
      dirname + path.delimiter + moduleName + stringifyOptions(options);

    const skipResolution =
      options && options.skipNodeResolution && !moduleName.includes(path.sep);

    return {
      extensions: this._extensions,
      key,
      moduleDirectory,
      paths,
      skipResolution,
    };
  }

  private _getCustomResolver(
    options?: Pick<ResolveModuleConfig, 'skipCustomResolver'>,
  ) {
    return options?.skipCustomResolver ? null : this._options.resolver;
  }

  /**
   * _getHasteModulePath attempts to return the path to a haste module.
   */
  private _getHasteModulePath(moduleName: string) {
    const parts = moduleName.split('/');
    const hastePackage = this.getPackage(parts.shift()!);
    if (hastePackage) {
      return path.join(path.dirname(hastePackage), ...parts);
    }
    return null;
  }

  // A specifier that differs from the file on disk only by case still resolves
  // on a case-insensitive file system (macOS, Windows) but not on a
  // case-sensitive one, so an import that "works" locally fails in CI with no
  // explanation. Collected rather than logged: `jest-runtime` drains these and
  // emits them through the test's console, which is where a user looks.
  private _checkModuleCasing(requested: string, resolved: string): void {
    const requestedName = path.parse(requested).name;
    let resolvedWithCasing = resolved;
    let resolvedName = path.parse(resolved).name;

    if (requestedName === resolvedName) {
      // Node resolution builds the path out of the specifier it was given, so
      // on a case-insensitive file system the resolved path repeats the
      // requested casing and only the directory listing holds the real one.
      const onDisk = this._getOnDiskPath(resolved);
      if (!onDisk) {
        return;
      }
      resolvedWithCasing = onDisk;
      resolvedName = path.parse(onDisk).name;
    }

    if (
      requestedName === resolvedName ||
      requestedName.toUpperCase() !== resolvedName.toUpperCase()
    ) {
      return;
    }

    // A resolver instance lives for a whole test file and resolution repeats
    // constantly, so a pair is only ever reported once.
    const key = `${requested}\0${resolvedWithCasing}`;
    if (this._reportedModuleCasing.has(key)) {
      return;
    }
    this._reportedModuleCasing.add(key);

    this._moduleCasingWarnings.push(
      `Module ${requested} resolved, but has different casing: ${resolvedWithCasing}`,
    );
  }

  // Returns the path of the file as the directory listing spells it when that
  // is not how `resolved` spells it, and null when the casing already matches.
  private _getOnDiskPath(resolved: string): string | null {
    const dir = path.dirname(resolved);
    const base = path.basename(resolved);
    const entries = this._getDirectoryEntries(dir);

    if (entries.has(base)) {
      return null;
    }

    const lowercaseBase = base.toLowerCase();
    for (const entry of entries) {
      if (entry.toLowerCase() === lowercaseBase) {
        return path.join(dir, entry);
      }
    }

    return null;
  }

  // Directory listings are cached: a resolver instance resolves from the same
  // directories over and over, and listing one of them per resolution would
  // cost more than the check is worth.
  private _getDirectoryEntries(dir: string): Set<string> {
    let entries = this._directoryEntries.get(dir);

    if (!entries) {
      try {
        entries = new Set(fs.readdirSync(dir));
      } catch {
        entries = new Set();
      }
      this._directoryEntries.set(dir, entries);
    }

    return entries;
  }

  private _throwModNotFoundError(from: string, moduleName: string): never {
    const relativePath =
      slash(path.relative(this._options.rootDir, from)) || '.';

    const similarlyNamedFiles = this._getSimilarlyNamedFiles(from, moduleName);
    const hint = similarlyNamedFiles
      ? `. Did you mean to import one of: ${similarlyNamedFiles}?`
      : '';

    throw new ModuleNotFoundError(
      `Cannot find module '${moduleName}' from '${relativePath}'${hint}`,
      moduleName,
    );
  }

  // On a case-sensitive file system a wrongly-cased import misses, but the file
  // it almost certainly meant sits in the same directory. Only case-only
  // matches are listed, so a lookup that genuinely has no answer stays quiet.
  private _getSimilarlyNamedFiles(from: string, moduleName: string): string {
    const moduleParentDir = path.dirname(
      path.resolve(path.dirname(from), moduleName),
    );

    const files = this._getDirectoryEntries(moduleParentDir);

    const moduleBaseName = path.parse(moduleName).name;
    const uppercaseModuleName = moduleBaseName.toUpperCase();

    return [...files]
      .filter(file => {
        const fileName = path.parse(file).name;

        return (
          fileName !== moduleBaseName &&
          fileName.toUpperCase() === uppercaseModuleName
        );
      })
      .join(', ');
  }

  private _getMapModuleName(matches: RegExpMatchArray | null) {
    return matches
      ? (moduleName: string) =>
          moduleName.replaceAll(
            /\$(\d+)/g,
            (_, index) => matches[Number.parseInt(index, 10)] || '',
          )
      : (moduleName: string) => moduleName;
  }

  // Matched against the specifier as written, so `fs` and `node:fs` are
  // separately targetable. A pattern for both is `^(node:)?fs$`.
  private _isAliasModule(moduleName: string): boolean {
    const moduleNameMapper = this._options.moduleNameMapper;
    if (!moduleNameMapper) {
      return false;
    }

    return moduleNameMapper.some(({regex}) => regex.test(moduleName));
  }

  isCoreModule(moduleName: string): boolean {
    let result = this._isCoreModuleCache.get(moduleName);
    if (result == null) {
      result =
        this._options.hasCoreModules &&
        isBuiltin(moduleName) &&
        !this._isAliasModule(moduleName);
      this._isCoreModuleCache.set(moduleName, result);
    }
    return result;
  }

  normalizeCoreModuleSpecifier(specifier: string): string {
    return specifier.startsWith('node:') ? specifier.slice(5) : specifier;
  }

  getModule(name: string): string | null {
    return this._moduleMap.getModule(
      name,
      this._options.defaultPlatform,
      this._supportsNativePlatform,
    );
  }

  getModulePath(from: string, moduleName: string): string {
    if (moduleName[0] !== '.' || path.isAbsolute(moduleName)) {
      return moduleName;
    }
    return path.normalize(`${path.dirname(from)}/${moduleName}`);
  }

  getPackage(name: string): string | null {
    return this._moduleMap.getPackage(
      name,
      this._options.defaultPlatform,
      this._supportsNativePlatform,
    );
  }

  getMockModule(
    from: string,
    name: string,
    options?: Pick<ResolveModuleConfig, 'conditions'>,
  ): string | null {
    const mock = this._lookupManualMock(name);
    if (mock) {
      return mock;
    }

    const resolvedName = this.resolveStubModuleName(from, name, options);
    if (resolvedName) {
      return this._lookupManualMock(resolvedName);
    }
    return null;
  }

  // A colon is not a legal filename character on Windows, so a manual mock for
  // `node:fs` lives at `__mocks__/fs`. Both specifier forms have to find it.
  private _lookupManualMock(name: string): string | null {
    const mock = this._moduleMap.getMockModule(name);
    if (mock) {
      return mock;
    }

    if (!this.isCoreModule(name)) {
      return null;
    }

    const normalized = this.normalizeCoreModuleSpecifier(name);
    if (normalized === name) {
      return null;
    }

    return this._moduleMap.getMockModule(normalized) ?? null;
  }

  async getMockModuleAsync(
    from: string,
    name: string,
    options: Pick<ResolveModuleConfig, 'conditions'>,
  ): Promise<string | null> {
    const mock = this._lookupManualMock(name);
    if (mock) {
      return mock;
    }

    const resolvedName = await this.resolveStubModuleNameAsync(
      from,
      name,
      options,
    );
    if (resolvedName) {
      return this._lookupManualMock(resolvedName);
    }
    return null;
  }

  getModulePaths(from: string): Array<string> {
    const cachedModule = this._modulePathCache.get(from);
    if (cachedModule) {
      return cachedModule;
    }

    const moduleDirectory = this._options.moduleDirectories;
    const paths = nodeModulesPaths(from, {moduleDirectory});
    if (paths.at(-1) === undefined) {
      // circumvent node-resolve bug that adds `undefined` as last item.
      paths.pop();
    }
    this._modulePathCache.set(from, paths);
    return paths;
  }

  getGlobalPaths(moduleName?: string): Array<string> {
    if (!moduleName || moduleName[0] === '.' || this.isCoreModule(moduleName)) {
      return [];
    }

    return GlobalPaths;
  }

  getModuleID(
    virtualMocks: Map<string, boolean>,
    from: string,
    moduleName = '',
    options: ResolveModuleConfig,
  ): string {
    const stringifiedOptions = stringifyOptions(options);
    const key = this._getModuleIDCacheKey(
      virtualMocks,
      from,
      moduleName,
      stringifiedOptions,
    );
    const cachedModuleID = this._moduleIDCache.get(key);
    if (cachedModuleID) {
      return cachedModuleID;
    }

    const moduleType = this._getModuleType(moduleName);
    const absolutePath = this._getAbsolutePath(
      virtualMocks,
      from,
      moduleName,
      options,
    );
    const mockPath = this._getMockPath(from, moduleName, options);

    const sep = path.delimiter;
    const id =
      moduleType +
      sep +
      (absolutePath ? absolutePath + sep : '') +
      (mockPath ? mockPath + sep : '') +
      (stringifiedOptions ? stringifiedOptions + sep : '');

    this._moduleIDCache.set(key, id);
    return id;
  }

  async getModuleIDAsync(
    virtualMocks: Map<string, boolean>,
    from: string,
    moduleName = '',
    options: ResolveModuleConfig,
  ): Promise<string> {
    const stringifiedOptions = stringifyOptions(options);
    const key = this._getModuleIDCacheKey(
      virtualMocks,
      from,
      moduleName,
      stringifiedOptions,
    );
    const cachedModuleID = this._moduleIDCache.get(key);
    if (cachedModuleID) {
      return cachedModuleID;
    }

    const moduleType = this._getModuleType(moduleName);
    const absolutePath = await this._getAbsolutePathAsync(
      virtualMocks,
      from,
      moduleName,
      options,
    );
    const mockPath = await this._getMockPathAsync(from, moduleName, options);

    const sep = path.delimiter;
    const id =
      moduleType +
      sep +
      (absolutePath ? absolutePath + sep : '') +
      (mockPath ? mockPath + sep : '') +
      (stringifiedOptions ? stringifiedOptions + sep : '');

    this._moduleIDCache.set(key, id);
    return id;
  }

  private _getModuleIDCacheKey(
    virtualMocks: Map<string, boolean>,
    from: string,
    moduleName: string,
    stringifiedOptions: string,
  ): string {
    const isVirtualMock =
      virtualMocks.size > 0 &&
      virtualMocks.get(this.getModulePath(from, moduleName)) === true;

    return (
      from +
      path.delimiter +
      moduleName +
      stringifiedOptions +
      path.delimiter +
      String(isVirtualMock)
    );
  }

  private _getModuleType(moduleName: string): 'node' | 'user' {
    return this.isCoreModule(moduleName) ? 'node' : 'user';
  }

  private _getAbsolutePath(
    virtualMocks: Map<string, boolean>,
    from: string,
    moduleName: string,
    options: ResolveModuleConfig,
  ): string | null {
    if (this.isCoreModule(moduleName)) {
      return this.normalizeCoreModuleSpecifier(moduleName);
    }
    if (moduleName.startsWith('data:')) {
      return moduleName;
    }
    return this._isModuleResolved(from, moduleName, options)
      ? this.getModule(moduleName)
      : this._getVirtualMockPath(virtualMocks, from, moduleName, options);
  }

  private async _getAbsolutePathAsync(
    virtualMocks: Map<string, boolean>,
    from: string,
    moduleName: string,
    options: ResolveModuleConfig,
  ): Promise<string | null> {
    if (this.isCoreModule(moduleName)) {
      return this.normalizeCoreModuleSpecifier(moduleName);
    }
    if (moduleName.startsWith('data:')) {
      return moduleName;
    }
    const isModuleResolved = await this._isModuleResolvedAsync(
      from,
      moduleName,
      options,
    );
    return isModuleResolved
      ? this.getModule(moduleName)
      : this._getVirtualMockPathAsync(virtualMocks, from, moduleName, options);
  }

  private _getMockPath(
    from: string,
    moduleName: string,
    options: Pick<ResolveModuleConfig, 'conditions'>,
  ): string | null {
    return this.isCoreModule(moduleName)
      ? null
      : this.getMockModule(from, moduleName, options);
  }

  private async _getMockPathAsync(
    from: string,
    moduleName: string,
    options: Pick<ResolveModuleConfig, 'conditions'>,
  ): Promise<string | null> {
    return this.isCoreModule(moduleName)
      ? null
      : this.getMockModuleAsync(from, moduleName, options);
  }

  private _getVirtualMockPath(
    virtualMocks: Map<string, boolean>,
    from: string,
    moduleName: string,
    options: ResolveModuleConfig,
  ): string {
    const virtualMockPath = this.getModulePath(from, moduleName);
    return virtualMocks.get(virtualMockPath)
      ? virtualMockPath
      : moduleName
        ? this.resolveModule(from, moduleName, options)
        : from;
  }

  private async _getVirtualMockPathAsync(
    virtualMocks: Map<string, boolean>,
    from: string,
    moduleName: string,
    options?: ResolveModuleConfig,
  ): Promise<string> {
    const virtualMockPath = this.getModulePath(from, moduleName);
    return virtualMocks.get(virtualMockPath)
      ? virtualMockPath
      : moduleName
        ? this.resolveModuleAsync(from, moduleName, options)
        : from;
  }

  private _isModuleResolved(
    from: string,
    moduleName: string,
    options: Pick<ResolveModuleConfig, 'conditions'>,
  ): boolean {
    return !!(
      this.getModule(moduleName) ||
      this.getMockModule(from, moduleName, options)
    );
  }

  private async _isModuleResolvedAsync(
    from: string,
    moduleName: string,
    options: Pick<ResolveModuleConfig, 'conditions'>,
  ): Promise<boolean> {
    return !!(
      this.getModule(moduleName) ||
      (await this.getMockModuleAsync(from, moduleName, options))
    );
  }

  private _getMappedModuleNameCache(): Map<string, string> {
    let cache = mappedModuleNameCaches.get(this);
    if (!cache) {
      cache = new Map();
      mappedModuleNameCaches.set(this, cache);
    }
    return cache;
  }

  resolveStubModuleName(
    from: string,
    moduleName: string,
    options?: Pick<ResolveModuleConfig, 'conditions' | 'skipCustomResolver'>,
  ): string | null {
    const moduleNameMapper = this._options.moduleNameMapper;
    if (moduleNameMapper == null || moduleNameMapper.length === 0) {
      return null;
    }

    const dirname = path.dirname(from);

    const {extensions, key, moduleDirectory, paths} =
      this._prepareForResolution(dirname, moduleName);
    const resolver = this._getCustomResolver(options);

    for (const {moduleName: mappedModuleName, regex} of moduleNameMapper) {
      const matches = moduleName.match(regex);
      if (matches) {
        // The sync and async hooks of a custom resolver may disagree.
        const cacheKey = resolver ? null : key + stringifyOptions(options);
        const cacheResult =
          cacheKey && this._getMappedModuleNameCache().get(cacheKey);
        if (cacheResult) {
          return cacheResult;
        }

        // Note: once a moduleNameMapper matches the name, it must result
        // in a module, or else an error is thrown.
        const mapModuleName = this._getMapModuleName(matches);
        const possibleModuleNames = Array.isArray(mappedModuleName)
          ? mappedModuleName
          : [mappedModuleName];
        let module: string | null = null;
        for (const possibleModuleName of possibleModuleNames) {
          const updatedName = mapModuleName(possibleModuleName);
          module =
            this.getModule(updatedName) ||
            Resolver.findNodeModule(updatedName, {
              basedir: dirname,
              conditions: options?.conditions,
              extensions,
              moduleDirectory,
              paths,
              resolver,
              rootDir: this._options.rootDir,
            });

          if (module) {
            break;
          }
        }

        if (!module) {
          throw createNoMappedModuleFoundError(
            moduleName,
            mapModuleName,
            mappedModuleName,
            regex,
            resolver,
          );
        }
        if (cacheKey) {
          this._getMappedModuleNameCache().set(cacheKey, module);
        }
        return module;
      }
    }
    return null;
  }

  async resolveStubModuleNameAsync(
    from: string,
    moduleName: string,
    options?: Pick<ResolveModuleConfig, 'conditions' | 'skipCustomResolver'>,
  ): Promise<string | null> {
    const moduleNameMapper = this._options.moduleNameMapper;
    if (moduleNameMapper == null || moduleNameMapper.length === 0) {
      return null;
    }

    const dirname = path.dirname(from);

    const {extensions, key, moduleDirectory, paths} =
      this._prepareForResolution(dirname, moduleName);
    const resolver = this._getCustomResolver(options);

    for (const {moduleName: mappedModuleName, regex} of moduleNameMapper) {
      const matches = moduleName.match(regex);
      if (matches) {
        // The sync and async hooks of a custom resolver may disagree.
        const cacheKey = resolver ? null : key + stringifyOptions(options);
        const cacheResult =
          cacheKey && this._getMappedModuleNameCache().get(cacheKey);
        if (cacheResult) {
          return cacheResult;
        }

        // Note: once a moduleNameMapper matches the name, it must result
        // in a module, or else an error is thrown.
        const mapModuleName = this._getMapModuleName(matches);
        const possibleModuleNames = Array.isArray(mappedModuleName)
          ? mappedModuleName
          : [mappedModuleName];
        let module: string | null = null;
        for (const possibleModuleName of possibleModuleNames) {
          const updatedName = mapModuleName(possibleModuleName);

          module =
            this.getModule(updatedName) ||
            (await Resolver.findNodeModuleAsync(updatedName, {
              basedir: dirname,
              conditions: options?.conditions,
              extensions,
              moduleDirectory,
              paths,
              resolver,
              rootDir: this._options.rootDir,
            }));

          if (module) {
            break;
          }
        }

        if (!module) {
          throw createNoMappedModuleFoundError(
            moduleName,
            mapModuleName,
            mappedModuleName,
            regex,
            resolver,
          );
        }
        if (cacheKey) {
          this._getMappedModuleNameCache().set(cacheKey, module);
        }
        return module;
      }
    }
    return null;
  }
}

// Callers on the hot path pass long-lived options objects, so the
// serialization for cache keys is memoized on object identity.
const stringifiedOptionsCache = new WeakMap<object, string>();

function stringifyOptions(options?: ResolveModuleConfig): string {
  if (!options) {
    return '';
  }

  let result = stringifiedOptionsCache.get(options);
  if (result == null) {
    result = JSON.stringify(options);
    stringifiedOptionsCache.set(options, result);
  }
  return result;
}

const createNoMappedModuleFoundError = (
  moduleName: string,
  mapModuleName: (moduleName: string) => string,
  mappedModuleName: string | Array<string>,
  regex: RegExp,
  resolver?: ((...args: Array<unknown>) => unknown) | string | null,
) => {
  const mappedAs = Array.isArray(mappedModuleName)
    ? JSON.stringify(mappedModuleName.map(mapModuleName), null, 2)
    : mappedModuleName;
  const original = Array.isArray(mappedModuleName)
    ? `${
        JSON.stringify(mappedModuleName, null, 6) // using 6 because of misalignment when nested below
          .slice(0, -1) + ' '.repeat(4)
      }]` /// align last bracket correctly as well
    : mappedModuleName;

  const error = new Error(
    chalk.red(`${chalk.bold('Configuration error')}:

Could not locate module ${chalk.bold(moduleName)} mapped as:
${chalk.bold(mappedAs)}.

Please check your configuration for these entries:
{
  "moduleNameMapper": {
    "${regex.toString()}": "${chalk.bold(original)}"
  },
  "resolver": ${chalk.bold(String(resolver))}
}`),
  );

  error.name = '';

  return error;
};

type ResolverSyncObject = {sync: SyncResolver; async?: AsyncResolver};
type ResolverAsyncObject = {sync?: SyncResolver; async: AsyncResolver};
export type ResolverObject = ResolverSyncObject | ResolverAsyncObject;

function asResolver(
  loadedResolver: unknown,
): SyncResolver | ResolverObject | null {
  if (typeof loadedResolver === 'function') {
    return loadedResolver as SyncResolver;
  }

  if (
    typeof loadedResolver === 'object' &&
    loadedResolver != null &&
    ((loadedResolver as ResolverObject).sync != null ||
      (loadedResolver as ResolverObject).async != null)
  ) {
    return loadedResolver as ResolverObject;
  }

  return null;
}

function toResolver(
  resolver: string,
  loadedResolver: unknown,
): SyncResolver | ResolverObject {
  if (loadedResolver == null) {
    throw new Error(`Resolver located at ${resolver} does not export anything`);
  }

  const resolverModule = asResolver(loadedResolver);

  if (resolverModule != null) {
    return resolverModule;
  }

  // An ES module is seen as a module namespace object, so a resolver written
  // as `export default` arrives on `default`. Look there before giving up.
  if (typeof loadedResolver === 'object') {
    const defaultExport = asResolver(
      (loadedResolver as {default?: unknown}).default,
    );

    if (defaultExport != null) {
      return defaultExport;
    }
  }

  throw new Error(
    `Resolver located at ${resolver} does not export a function or an object with "sync" and "async" props`,
  );
}

// `Resolver.findNodeModule` is synchronous, but an ES module resolver can only
// be loaded asynchronously - and one with a top-level await can never be
// `require`d at all. Resolvers are therefore loaded ahead of time, once per
// process, and read back out of here when resolution actually runs.
const preloadedResolvers = new Map<string, SyncResolver | ResolverObject>();

/**
 * Load a user resolver so that later synchronous resolution can use it.
 * Called from `normalize` in the main process and from the test worker's
 * `setup`, both of which run before any module is resolved.
 */
export async function preloadResolver(
  resolver: string | undefined | null,
): Promise<void> {
  if (resolver == null || preloadedResolvers.has(resolver)) {
    return;
  }

  // Keep the namespace object intact: a resolver may expose `sync`/`async`
  // as named exports rather than a default export.
  const loadedResolver = await requireOrImportModule<unknown>(resolver, false);

  preloadedResolvers.set(resolver, toResolver(resolver, loadedResolver));
}

function loadResolver(
  resolver: string | undefined | null,
): SyncResolver | ResolverObject {
  if (resolver == null) {
    return defaultResolver;
  }

  const preloaded = preloadedResolvers.get(resolver);

  if (preloaded != null) {
    return preloaded;
  }

  // Not preloaded - an embedder built a `Resolver` without going through
  // `normalize`. `require` still covers CommonJS, and ES modules too on the
  // versions of Node that can `require` them.
  try {
    return toResolver(resolver, require(resolver));
  } catch (error: any) {
    if (
      error.code === 'ERR_REQUIRE_ESM' ||
      error.code === 'ERR_REQUIRE_ASYNC_MODULE'
    ) {
      throw new Error(
        `Jest: resolver located at ${resolver} could not be loaded synchronously. Call \`preloadResolver\` from "jest-resolve" before resolving - a resolver with a top-level await always needs it, and so does any ES module on Node older than 20.19 / 22.12.`,
        {cause: error},
      );
    }

    throw error;
  }
}
