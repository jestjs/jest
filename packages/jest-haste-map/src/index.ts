/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {createHash} from 'node:crypto';
import {EventEmitter} from 'node:events';
import {tmpdir} from 'node:os';
import * as path from 'node:path';
import * as fs from 'graceful-fs';
import type {Config} from '@jest/types';
import {escapePathForRegex} from 'jest-regex-util';
import {
  type MockResolver,
  isError,
  loadMockResolver,
  requireOrImportModule,
} from 'jest-util';
import HasteFS from './HasteFS';
import HasteModuleMap from './ModuleMap';
import H from './constants';
import {crawl as crawlFiles} from './crawlers';
import {CacheManager} from './lib/CacheManager';
import {DuplicateError, FileProcessor} from './lib/FileProcessor';
import {WorkerPool} from './lib/WorkerPool';
import {
  buildDirectoryIgnoreMatcher,
  buildIgnoreMatcher,
} from './lib/buildIgnoreMatcher';
import * as fastPath from './lib/fast_path';
import getPlatformExtension from './lib/getPlatformExtension';
import {isIgnorableFileError} from './lib/isIgnorableFileError';
import normalizePathSep from './lib/normalizePathSep';
import {copyMap, createEmptyMap} from './lib/util';
import {VCS_DIRECTORIES} from './lib/vcsDirectories';
import {getWatchmanAvailability} from './lib/watchmanSockname';
import type {
  DependencyExtractor,
  FileData,
  HasteMapStatic,
  HasteRegExp,
  IHasteMap,
  IModuleMap,
  InternalHasteMap,
  HasteMap as InternalHasteMapObject,
  ModuleMapItem,
  SerializableModuleMap,
} from './types';
import {WatcherDriver, shouldUseWatchman} from './watchers';
import {ChangeQueue} from './watchers/ChangeQueue';
// TypeScript doesn't like us importing from outside `rootDir`, but it doesn't
// understand `require`.
const {version: VERSION} = require('../package.json');

type Options = {
  cacheDirectory?: string;
  computeDependencies?: boolean;
  computeSha1?: boolean;
  console?: Console;
  dependencyExtractor?: string | null;
  enableSymlinks?: boolean;
  extensions: Array<string>;
  forceNodeFilesystemAPI?: boolean;
  hasteImplModulePath?: string;
  hasteMapModulePath?: string;
  id: string;
  ignorePattern?: HasteRegExp;
  maxWorkers: number;
  mockResolver?: string;
  mocksPattern?: string;
  platforms: Array<string>;
  resetCache?: boolean;
  retainAllFiles: boolean;
  rootDir: string;
  roots: Array<string>;
  skipPackageJson?: boolean;
  throwOnModuleCollision?: boolean;
  useWatchman?: boolean;
  watch?: boolean;
  workerThreads?: boolean;
};

type InternalOptions = {
  cacheDirectory: string;
  computeDependencies: boolean;
  computeSha1: boolean;
  dependencyExtractor: string | null;
  enableSymlinks: boolean;
  extensions: Array<string>;
  forceNodeFilesystemAPI: boolean;
  hasteImplModulePath?: string;
  id: string;
  ignorePattern?: HasteRegExp;
  maxWorkers: number;
  mockResolver?: MockResolver;
  mocksPattern: RegExp | null;
  platforms: Array<string>;
  resetCache?: boolean;
  retainAllFiles: boolean;
  rootDir: string;
  roots: Array<string>;
  skipPackageJson: boolean;
  throwOnModuleCollision: boolean;
  useWatchman: boolean;
  watch: boolean;
  workerThreads?: boolean;
};

export const ModuleMap = HasteModuleMap as {
  create: (rootPath: string) => IModuleMap;
};
export type {
  IHasteFS,
  IHasteMap,
  IModuleMap,
  SerializableModuleMap,
} from './types';

const VCS_DIRECTORIES_SOURCE = VCS_DIRECTORIES.map(vcs =>
  escapePathForRegex(path.sep + vcs + path.sep),
).join('|');

type WatchedPath = {filePath: string; root: string};

// `ENOTDIR` means a parent directory was replaced with a file.
function lstatIfPresent(filePath: string): fs.Stats | undefined {
  try {
    return fs.lstatSync(filePath, {throwIfNoEntry: false});
  } catch (error) {
    if (isError(error) && 'code' in error && error.code === 'ENOTDIR') {
      return undefined;
    }
    throw error;
  }
}

function changeType(stat: fs.Stats | undefined, isTracked: boolean): string {
  if (stat === undefined) {
    return 'delete';
  }
  return isTracked ? 'change' : 'add';
}

/**
 * HasteMap is a JavaScript implementation of Facebook's haste module system.
 *
 * This implementation is inspired by https://github.com/facebook/node-haste
 * and was built with for high-performance in large code repositories with
 * hundreds of thousands of files. This implementation is scalable and provides
 * predictable performance.
 *
 * Because the haste map creation and synchronization is critical to startup
 * performance and most tasks are blocked by I/O this class makes heavy use of
 * synchronous operations. It uses worker processes for parallelizing file
 * access and metadata extraction.
 *
 * The data structures created by `jest-haste-map` can be used directly from the
 * cache without further processing. The metadata objects in the `files` and
 * `map` objects contain cross-references: a metadata object from one can look
 * up the corresponding metadata object in the other map. Note that in most
 * projects, the number of files will be greater than the number of haste
 * modules one module can refer to many files based on platform extensions.
 *
 * type HasteMap = {
 *   clocks: WatchmanClocks,
 *   files: {[filepath: string]: FileMetaData},
 *   map: {[id: string]: ModuleMapItem},
 *   mocks: {[id: string]: string},
 * }
 *
 * // Watchman clocks are used for query synchronization and file system deltas.
 * type WatchmanClocks = {[filepath: string]: string};
 *
 * type FileMetaData = {
 *   id: ?string, // used to look up module metadata objects in `map`.
 *   mtime: number, // check for outdated files.
 *   size: number, // size of the file in bytes.
 *   visited: boolean, // whether the file has been parsed or not.
 *   dependencies: Array<string>, // all relative dependencies of this file.
 *   sha1: ?string, // SHA-1 of the file, if requested via options.
 * };
 *
 * // Modules can be targeted to a specific platform based on the file name.
 * // Example: platform.ios.js and Platform.android.js will both map to the same
 * // `Platform` module. The platform should be specified during resolution.
 * type ModuleMapItem = {[platform: string]: ModuleMetaData};
 *
 * //
 * type ModuleMetaData = {
 *   path: string, // the path to look up the file object in `files`.
 *   type: string, // the module type (either `package` or `module`).
 * };
 *
 * Note that the data structures described above are conceptual only. The actual
 * implementation uses arrays and constant keys for metadata storage. Instead of
 * `{id: 'flatMap', mtime: 3421, size: 42, visited: true, dependencies: []}` the real
 * representation is similar to `['flatMap', 3421, 42, 1, []]` to save storage space
 * and reduce parse and write time of a big JSON blob.
 *
 * The HasteMap is created as follows:
 *  1. read data from the cache or create an empty structure.
 *
 *  2. crawl the file system.
 *     * empty cache: crawl the entire file system.
 *     * cache available:
 *       * if watchman is available: get file system delta changes.
 *       * if watchman is unavailable: crawl the entire file system.
 *     * build metadata objects for every file. This builds the `files` part of
 *       the `HasteMap`.
 *
 *  3. parse and extract metadata from changed files.
 *     * this is done in parallel over worker processes to improve performance.
 *     * the worst case is to parse all files.
 *     * the best case is no file system access and retrieving all data from
 *       the cache.
 *     * the average case is a small number of changed files.
 *
 *  4. serialize the new `HasteMap` in a cache file.
 *     Worker processes can directly access the cache through `HasteMap.read()`.
 *
 */
class HasteMap extends EventEmitter implements IHasteMap {
  private _buildPromise: Promise<InternalHasteMapObject> | null = null;
  private _cacheManager!: CacheManager;
  private _changeQueue?: ChangeQueue;
  private readonly _pathsChangedDuringBuild = new Map<string, WatchedPath>();
  private _fileProcessor!: FileProcessor;
  private _ignoreFn: (filePath: string) => boolean = () => false;
  private readonly _console: Console;
  private readonly _options: InternalOptions;
  private _watcherDriver?: WatcherDriver;
  private _workerPool!: WorkerPool;

  static getStatic(config: Config.ProjectConfig): HasteMapStatic {
    if (config.haste.hasteMapModulePath) {
      return require(config.haste.hasteMapModulePath);
    }
    return HasteMap;
  }

  static async create(options: Options): Promise<IHasteMap> {
    if (options.hasteMapModulePath) {
      const CustomHasteMap = require(options.hasteMapModulePath);
      return new CustomHasteMap(options);
    }
    const hasteMap = new HasteMap(options);

    await hasteMap.setupCachePath(options);

    return hasteMap;
  }

  private constructor(options: Options) {
    super();
    this._options = {
      cacheDirectory: options.cacheDirectory || tmpdir(),
      computeDependencies: options.computeDependencies ?? true,
      computeSha1: options.computeSha1 || false,
      dependencyExtractor: options.dependencyExtractor || null,
      enableSymlinks: options.enableSymlinks ?? false,
      extensions: options.extensions,
      forceNodeFilesystemAPI: options.forceNodeFilesystemAPI ?? true,
      hasteImplModulePath: options.hasteImplModulePath,
      id: options.id,
      maxWorkers: options.maxWorkers,
      mockResolver: options.mockResolver
        ? loadMockResolver(options.mockResolver)
        : undefined,
      mocksPattern: options.mocksPattern
        ? new RegExp(options.mocksPattern)
        : null,
      platforms: options.platforms,
      resetCache: options.resetCache,
      retainAllFiles: options.retainAllFiles,
      rootDir: options.rootDir,
      roots: [...new Set(options.roots)],
      skipPackageJson: !!options.skipPackageJson,
      throwOnModuleCollision: !!options.throwOnModuleCollision,
      useWatchman: options.useWatchman ?? true,
      watch: !!options.watch,
      workerThreads: options.workerThreads,
    };
    this._console = options.console || globalThis.console;

    if (options.ignorePattern) {
      if (options.ignorePattern instanceof RegExp) {
        this._options.ignorePattern = new RegExp(
          `${options.ignorePattern.source}|${VCS_DIRECTORIES_SOURCE}`,
          options.ignorePattern.flags,
        );
      } else {
        throw new TypeError(
          'jest-haste-map: the `ignorePattern` option must be a RegExp',
        );
      }
    } else {
      this._options.ignorePattern = new RegExp(VCS_DIRECTORIES_SOURCE);
    }

    if (this._options.enableSymlinks && this._options.useWatchman) {
      throw new Error(
        'jest-haste-map: enableSymlinks config option was set, but ' +
          'is incompatible with watchman.\n' +
          'Set either `enableSymlinks` to false or `useWatchman` to false.',
      );
    }

    this._ignoreFn = buildIgnoreMatcher(
      this._options.ignorePattern,
      this._options.retainAllFiles,
    );
    this._workerPool = new WorkerPool({
      maxWorkers: this._options.maxWorkers,
      workerPath: require.resolve('./worker'),
      workerThreads: this._options.workerThreads,
    });
    this._fileProcessor = new FileProcessor(
      {
        computeDependencies: this._options.computeDependencies,
        computeSha1: this._options.computeSha1,
        dependencyExtractor: this._options.dependencyExtractor,
        hasteImplModulePath: this._options.hasteImplModulePath,
        mockResolver: this._options.mockResolver,
        mocksPattern: this._options.mocksPattern,
        platforms: this._options.platforms,
        retainAllFiles: this._options.retainAllFiles,
        rootDir: this._options.rootDir,
        skipPackageJson: this._options.skipPackageJson,
        throwOnModuleCollision: this._options.throwOnModuleCollision,
      },
      this._console,
      this._workerPool,
    );
  }

  private async setupCachePath(options: Options): Promise<void> {
    const rootDirHash = createHash('sha1')
      .update(options.rootDir)
      .digest('hex')
      .slice(0, 32);
    let hasteImplHash = '';
    let dependencyExtractorHash = '';
    // The cache holds the names of mocks, which the resolver decides. They can
    // also depend on where the resolver is, through `__dirname`.
    const mockResolverSource = options.mockResolver
      ? fs.readFileSync(options.mockResolver, 'utf8')
      : '';

    if (options.hasteImplModulePath) {
      const hasteImpl = require(options.hasteImplModulePath);
      if (hasteImpl.getCacheKey) {
        hasteImplHash = String(hasteImpl.getCacheKey());
      }
    }

    if (options.dependencyExtractor) {
      const dependencyExtractor =
        await requireOrImportModule<DependencyExtractor>(
          options.dependencyExtractor,
          false,
        );
      if (dependencyExtractor.getCacheKey) {
        dependencyExtractorHash = String(dependencyExtractor.getCacheKey());
      }
    }

    const cachePath = HasteMap.getCacheFilePath(
      this._options.cacheDirectory,
      `haste-map-${this._options.id}-${rootDirHash}`,
      VERSION,
      this._options.id,
      this._options.roots
        .map(root => fastPath.relative(options.rootDir, root))
        .join(':'),
      this._options.extensions.join(':'),
      this._options.platforms.join(':'),
      this._options.computeSha1.toString(),
      options.mocksPattern || '',
      options.mockResolver || '',
      mockResolverSource,
      (options.ignorePattern || '').toString(),
      hasteImplHash,
      dependencyExtractorHash,
      this._options.computeDependencies.toString(),
    );
    this._cacheManager = new CacheManager(cachePath);
  }

  static getCacheFilePath(
    tmpdir: string,
    id: string,
    ...extra: Array<string>
  ): string {
    // NUL-delimited so that adjacent fields cannot run together and let two
    // different option sets hash to the same cache file.
    const hash = createHash('sha1').update(extra.join('\0'));
    return path.join(
      tmpdir,
      `${id.replaceAll(/\W/g, '-')}-${hash.digest('hex').slice(0, 32)}`,
    );
  }

  static getModuleMapFromJSON(json: SerializableModuleMap): HasteModuleMap {
    return HasteModuleMap.fromJSON(json);
  }

  getCacheFilePath(): string {
    return this._cacheManager.path;
  }

  build(): Promise<InternalHasteMapObject> {
    if (!this._buildPromise) {
      this._buildPromise = (async () => {
        await this._watchDuringBuild();
        const data = await this._buildFileMap();

        // Persist when we don't know if files changed (changedFiles undefined)
        // or when we know a file was changed or deleted.
        let hasteMap: InternalHasteMap;
        if (
          data.changedFiles === undefined ||
          data.changedFiles.size > 0 ||
          data.removedFiles.size > 0
        ) {
          hasteMap = await this._buildHasteMap(data);
          this._persist(hasteMap);
        } else {
          hasteMap = data.hasteMap;
        }

        const rootDir = this._options.rootDir;
        const hasteFS = new HasteFS({
          files: hasteMap.files,
          rootDir,
        });
        const moduleMap = new HasteModuleMap({
          duplicates: hasteMap.duplicates,
          map: hasteMap.map,
          mocks: hasteMap.mocks,
          rootDir,
        });
        const __hasteMapForTest =
          (process.env.NODE_ENV === 'test' && hasteMap) || null;
        await this._watch(hasteMap);
        return {
          __hasteMapForTest,
          hasteFS,
          moduleMap,
        };
      })().catch(async error => {
        await this.end();
        throw error;
      });
    }
    return this._buildPromise;
  }

  /**
   * 1. read data from the cache or create an empty structure.
   */
  read(): InternalHasteMap {
    return this._cacheManager.read();
  }

  readModuleMap(): HasteModuleMap {
    const data = this.read();
    return new HasteModuleMap({
      duplicates: data.duplicates,
      map: data.map,
      mocks: data.mocks,
      rootDir: this._options.rootDir,
    });
  }

  /**
   * 2. crawl the file system.
   */
  private async _buildFileMap(): Promise<{
    removedFiles: FileData;
    changedFiles?: FileData;
    hasteMap: InternalHasteMap;
  }> {
    const hasteMap = this._options.resetCache
      ? this._createEmptyMap()
      : this._cacheManager.read();
    return this._crawl(hasteMap);
  }

  /**
   * 3. parse and extract metadata from changed files.
   */
  private _processFile(
    hasteMap: InternalHasteMap,
    filePath: string,
  ): Promise<void> | null {
    return this._fileProcessor.processFile(
      hasteMap,
      hasteMap.map,
      hasteMap.mocks,
      filePath,
      {forceInBand: true},
    );
  }

  private _buildHasteMap(data: {
    removedFiles: FileData;
    changedFiles?: FileData;
    hasteMap: InternalHasteMap;
  }): Promise<InternalHasteMap> {
    return this._fileProcessor.buildHasteMap(data, (map, relPath, name) =>
      this._recoverDuplicates(map, relPath, name),
    );
  }

  /**
   * 4. serialize the new `HasteMap` in a cache file.
   */
  private _persist(hasteMap: InternalHasteMap) {
    this._cacheManager.persist(hasteMap);
  }

  private async _crawl(hasteMap: InternalHasteMap) {
    const options = this._options;
    const watchmanAvailability = options.useWatchman
      ? await getWatchmanAvailability(options.cacheDirectory)
      : undefined;
    return crawlFiles(
      {
        computeSha1: options.computeSha1,
        console: this._console,
        data: hasteMap,
        enableSymlinks: options.enableSymlinks,
        extensions: options.extensions,
        forceNodeFilesystemAPI: options.forceNodeFilesystemAPI,
        ignore: this._ignore.bind(this),
        ignoreDirectory: buildDirectoryIgnoreMatcher(options.ignorePattern),
        retainAllFiles: options.retainAllFiles,
        rootDir: options.rootDir,
        roots: options.roots,
        watchmanSockname: watchmanAvailability?.sockname,
      },
      watchmanAvailability?.installed ?? false,
      () => this._watchWithoutWatchman(),
    );
  }

  /**
   * Watch mode
   */
  private async _watch(hasteMap: InternalHasteMap): Promise<void> {
    if (!this._options.watch) {
      return;
    }

    // In watch mode, we'll only warn about module collisions and we'll retain
    // all files, even changes to node_modules.
    this._options.throwOnModuleCollision = false;
    this._options.retainAllFiles = true;
    const ignoreInCrawl = this._ignoreFn;
    this._ignoreFn = buildIgnoreMatcher(this._options.ignorePattern, true);
    this._fileProcessor = new FileProcessor(
      {
        computeDependencies: this._options.computeDependencies,
        computeSha1: this._options.computeSha1,
        dependencyExtractor: this._options.dependencyExtractor,
        hasteImplModulePath: this._options.hasteImplModulePath,
        mockResolver: this._options.mockResolver,
        mocksPattern: this._options.mocksPattern,
        platforms: this._options.platforms,
        retainAllFiles: true,
        rootDir: this._options.rootDir,
        skipPackageJson: this._options.skipPackageJson,
        throwOnModuleCollision: false,
      },
      this._console,
      this._workerPool,
    );

    this._changeQueue = new ChangeQueue(hasteMap, this._options.extensions, {
      cleanup: () => this._workerPool.end(),
      emit: event => this.emit('change', event),
      hasListeners: () => this.listenerCount('change') > 0,
      ignore: filePath => this._ignore(filePath),
      ignoreInCrawl,
      mockResolver: this._options.mockResolver,
      mocksPattern: this._options.mocksPattern,
      onError: error =>
        this._console.error(`jest-haste-map: watch error:\n  ${error.stack}\n`),
      platforms: this._options.platforms,
      processFile: (map, filePath) => this._processFile(map, filePath),
      recoverDuplicates: (map, relPath, name) =>
        this._recoverDuplicates(map, relPath, name),
      rootDir: this._options.rootDir,
    });

    this._changeQueue.start();
    if (this._watcherDriver) {
      this._replayChangesDuringBuild(hasteMap);
    } else {
      await this._startWatchers(true, watchRoot =>
        this._crawlClock(hasteMap, watchRoot),
      );
    }
  }

  // Watchman reports what changed since the crawl's clock, so it starts after
  // the crawl. Other watchers start here, and their events wait for the build.
  private async _watchDuringBuild(): Promise<void> {
    if (!this._options.watch) {
      return;
    }
    const useWatchman = await shouldUseWatchman(
      this._options.useWatchman,
      this._options.cacheDirectory,
    );
    if (!useWatchman) {
      await this._startWatchers(false, () => undefined);
    }
  }

  // The watchman watcher fails where the watchman crawl does. The other
  // watchers have to start before the crawl that replaces it.
  private async _watchWithoutWatchman(): Promise<void> {
    if (this._options.watch) {
      await this._startWatchers(false, () => undefined);
    }
  }

  private async _startWatchers(
    useWatchman: boolean,
    getWatchmanClock: (watchRoot: string) => string | undefined,
  ): Promise<void> {
    this._watcherDriver = new WatcherDriver({
      console: this._console,
      extensions: this._options.extensions,
      getWatchmanClock,
      ignorePattern: this._options.ignorePattern,
      onError: error => this._onWatchError(error),
      roots: this._options.roots,
      useWatchman,
    });

    await this._watcherDriver.start(
      (type, filePath, root, stat, isFreshInstance) => {
        if (this._changeQueue) {
          this._changeQueue.onChange(
            type,
            filePath,
            root,
            stat,
            isFreshInstance,
          );
        } else {
          this._pathsChangedDuringBuild.set(path.join(root, filePath), {
            filePath,
            root,
          });
        }
      },
    );
  }

  // The crawl saw some of these changes and missed others, so each path is
  // compared with the map as it is now, whatever its events said.
  private _replayChangesDuringBuild(hasteMap: InternalHasteMap): void {
    for (const [absolutePath, watchedPath] of this._pathsChangedDuringBuild) {
      let stat;
      try {
        stat = lstatIfPresent(absolutePath);
      } catch (error) {
        // A path that cannot be read must not stop Jest from starting.
        if (!isIgnorableFileError(error as NodeJS.ErrnoException)) {
          this._onWatchError(error as Error);
        }
        continue;
      }
      const isTracked = hasteMap.files.has(
        fastPath.relative(this._options.rootDir, absolutePath),
      );
      this._changeQueue!.onChange(
        changeType(stat, isTracked),
        watchedPath.filePath,
        watchedPath.root,
        stat,
      );
    }
    this._pathsChangedDuringBuild.clear();
  }

  private _onWatchError(error: Error): void {
    this._console.error(`jest-haste-map: watch error:\n  ${error.stack}\n`);
  }

  private _crawlClock(
    hasteMap: InternalHasteMap,
    watchRoot: string,
  ): string | undefined {
    const clock = hasteMap.clocks.get(
      fastPath.relative(this._options.rootDir, normalizePathSep(watchRoot)),
    );
    return typeof clock === 'string' ? clock : undefined;
  }

  /**
   * This function should be called when the file under `filePath` is removed
   * or changed. When that happens, we want to figure out if that file was
   * part of a group of files that had the same ID. If it was, we want to
   * remove it from the group. Furthermore, if there is only one file
   * remaining in the group, then we want to restore that single file as the
   * correct resolution for its ID, and cleanup the duplicates index.
   */
  private _recoverDuplicates(
    hasteMap: InternalHasteMap,
    relativeFilePath: string,
    moduleName: string,
  ) {
    let dupsByPlatform = hasteMap.duplicates.get(moduleName);
    if (dupsByPlatform == null) {
      return;
    }

    const platform =
      getPlatformExtension(relativeFilePath, this._options.platforms) ||
      H.GENERIC_PLATFORM;
    let dups = dupsByPlatform.get(platform);
    if (dups == null) {
      return;
    }

    dupsByPlatform = copyMap(dupsByPlatform);
    hasteMap.duplicates.set(moduleName, dupsByPlatform);

    dups = copyMap(dups);
    dupsByPlatform.set(platform, dups);
    dups.delete(relativeFilePath);

    if (dups.size !== 1) {
      return;
    }

    const uniqueModule = dups.entries().next().value;

    if (!uniqueModule) {
      return;
    }

    let dedupMap = hasteMap.map.get(moduleName);

    if (!dedupMap) {
      dedupMap = Object.create(null) as ModuleMapItem;
      hasteMap.map.set(moduleName, dedupMap);
    }
    dedupMap[platform] = uniqueModule;
    dupsByPlatform.delete(platform);
    if (dupsByPlatform.size === 0) {
      hasteMap.duplicates.delete(moduleName);
    }
  }

  async end(): Promise<void> {
    this._changeQueue?.stop();
    await this._watcherDriver?.close();
  }

  /**
   * Helpers
   */
  private _ignore(filePath: string): boolean {
    return this._ignoreFn(filePath);
  }

  private _createEmptyMap(): InternalHasteMap {
    return createEmptyMap();
  }

  static H = H;
}

export {DuplicateError};

// Export the smallest API surface required by Jest
type IJestHasteMap = HasteMapStatic & {
  create(options: Options): Promise<IHasteMap>;
  getStatic(config: Config.ProjectConfig): HasteMapStatic;
};
const JestHasteMap: IJestHasteMap = HasteMap;
export default JestHasteMap;
