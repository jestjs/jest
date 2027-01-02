/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import * as fs from 'graceful-fs';
import type {Stats} from 'graceful-fs';
import {type MockResolver, invariant} from 'jest-util';
import HasteFS from '../HasteFS';
import HasteModuleMap from '../ModuleMap';
import H from '../constants';
import {resolveMockName} from '../getMockName';
import * as fastPath from '../lib/fast_path';
import getPlatformExtension from '../lib/getPlatformExtension';
import normalizePathSep from '../lib/normalizePathSep';
import {copy} from '../lib/util';
import type {
  ChangeEvent,
  EventsQueue,
  FileMetaData,
  InternalHasteMap,
} from '../types';

const CHANGE_INTERVAL = 30;

export type Callbacks = {
  cleanup: () => void;
  emit: (event: ChangeEvent) => void;
  hasListeners: () => boolean;
  ignore: (filePath: string) => boolean;
  ignoreInCrawl: (filePath: string) => boolean;
  mockResolver?: MockResolver;
  mocksPattern: RegExp | null;
  onError: (error: Error) => void;
  platforms: Array<string>;
  processFile: (
    hasteMap: InternalHasteMap,
    filePath: string,
  ) => Promise<void> | null;
  recoverDuplicates: (
    hasteMap: InternalHasteMap,
    relativeFilePath: string,
    moduleName: string,
  ) => void;
  rootDir: string;
};

// Watchman truncates an mtime to the millisecond, and `Stats.mtime` rounds it.
// `Stats.mtimeMs` is a double, too coarse to truncate the same way.
function hasSameMtime(metadata: FileMetaData, stat: Stats): boolean {
  const mtime = metadata[H.MTIME];
  const roundedMtime = stat.mtime.getTime();
  return mtime === roundedMtime || mtime === roundedMtime - 1;
}

export class ChangeQueue {
  private readonly _callbacks: Callbacks;
  private readonly _extensions: Set<string>;
  private _changeInterval?: ReturnType<typeof setInterval>;
  private _changeQueue: Promise<null | void> = Promise.resolve();
  private _eventsQueue: EventsQueue = [];
  private _pendingEventKeys = new Set<string>();
  private _hasteMap: InternalHasteMap;
  // We only need to copy the entire haste map once per "frame".
  private _mustCopy = true;
  // The number of tracked files under each directory, at any depth. It is
  // built for the first deleted directory and kept current from then on.
  private _fileCountByDirectory?: Map<string, number>;

  constructor(
    hasteMap: InternalHasteMap,
    extensions: Array<string>,
    callbacks: Callbacks,
  ) {
    this._hasteMap = hasteMap;
    this._extensions = new Set(extensions.map(extension => `.${extension}`));
    this._callbacks = callbacks;
  }

  start(): void {
    this._changeInterval = setInterval(
      () => this._emitChange(),
      CHANGE_INTERVAL,
    );
  }

  stop(): void {
    if (this._changeInterval) {
      clearInterval(this._changeInterval);
    }
  }

  onChange(
    type: string,
    filePath: string,
    root: string,
    stat?: Stats,
    isFreshInstance = false,
  ): void {
    const {ignore, ignoreInCrawl, rootDir} = this._callbacks;

    filePath = path.join(root, normalizePathSep(filePath));

    if (stat?.isDirectory()) {
      this._enqueue(() => this._removeReplacedFiles(filePath));
      return;
    }

    if (!this._extensions.has(path.extname(filePath))) {
      if (type === 'delete') {
        this._enqueue(() => this._removeFilesIn(filePath));
      }
      return;
    }

    // Asked of files only: `ignore` can reject the path of a directory and
    // accept files in it.
    if (ignore(filePath)) {
      return;
    }

    const relativeFilePath = fastPath.relative(rootDir, filePath);
    const fileMetadata = this._hasteMap.files.get(relativeFilePath);

    // A restarted watchman server lists every file, also those the crawl skips.
    if (isFreshInstance && !fileMetadata && ignoreInCrawl(filePath)) {
      return;
    }

    // The file has been accessed, not modified.
    if (
      type === 'change' &&
      fileMetadata &&
      stat &&
      hasSameMtime(fileMetadata, stat) &&
      fileMetadata[H.SIZE] === stat.size
    ) {
      return;
    }

    this._enqueue(() => this._applyChange(type, filePath, stat));
  }

  private _applyChange(
    type: string,
    filePath: string,
    stat: Stats | undefined,
  ): Promise<null> | null {
    const relativeFilePath = fastPath.relative(
      this._callbacks.rootDir,
      filePath,
    );
    const dedupKey = `${type}:${filePath}:${stat ? `${stat.mtime.getTime()}:${stat.size}` : ''}`;
    if (this._pendingEventKeys.has(dedupKey)) {
      return null;
    }

    // A `touch` of a directory reports all the files in it as added. This check
    // runs in the queue, since an earlier delete of the file can be pending.
    const metadata = this._hasteMap.files.get(relativeFilePath);
    if (
      type === 'add' &&
      metadata &&
      stat &&
      hasSameMtime(metadata, stat) &&
      metadata[H.SIZE] === stat.size
    ) {
      return null;
    }

    this._copyHasteMapOncePerFrame();

    const add = () => {
      this._pendingEventKeys.add(dedupKey);
      this._eventsQueue.push({filePath, stat, type});
      return null;
    };

    // If it's not an addition, delete the file and all its metadata.
    if (this._hasteMap.files.has(relativeFilePath)) {
      this._removeFile(relativeFilePath);
    } else {
      // A directory can carry a tracked extension, e.g. `chart.js`.
      this._removeFilesIn(filePath);
    }

    // If the file was added or changed, parse it and update the haste map.
    if (type === 'add' || type === 'change') {
      invariant(stat, 'since the file exists or changed, it should have stats');
      const newMetadata: FileMetaData = [
        '',
        stat.mtime.getTime(),
        stat.size,
        0,
        '',
        null,
      ];
      this._hasteMap.files.set(relativeFilePath, newMetadata);
      this._countFile(relativeFilePath, 1);
      const promise = this._callbacks.processFile(this._hasteMap, filePath);
      this._callbacks.cleanup();
      if (promise) {
        return promise.then(add);
      }
      // If a file in node_modules has changed, emit an event regardless.
      add();
    } else {
      add();
    }
    return null;
  }

  private _enqueue(task: () => Promise<null | void> | null | void): void {
    this._changeQueue = this._changeQueue.then(task).catch((error: Error) => {
      this._callbacks.onError(error);
    });
  }

  private _copyHasteMapOncePerFrame(): void {
    if (!this._mustCopy) {
      return;
    }
    this._mustCopy = false;
    this._hasteMap = {
      clocks: new Map(this._hasteMap.clocks),
      duplicates: new Map(this._hasteMap.duplicates),
      files: new Map(this._hasteMap.files),
      map: new Map(this._hasteMap.map),
      mockDuplicates: new Map(this._hasteMap.mockDuplicates),
      mocks: new Map(this._hasteMap.mocks),
    };
  }

  private _removeFile(relativeFilePath: string): void {
    const metadata = this._hasteMap.files.get(relativeFilePath);
    invariant(metadata, 'a file to remove should be tracked');
    const filePath = fastPath.resolve(
      this._callbacks.rootDir,
      relativeFilePath,
    );
    const moduleName = metadata[H.ID];
    const platform =
      getPlatformExtension(filePath, this._callbacks.platforms) ||
      H.GENERIC_PLATFORM;
    this._hasteMap.files.delete(relativeFilePath);
    this._countFile(relativeFilePath, -1);

    let moduleMap = this._hasteMap.map.get(moduleName);
    if (moduleMap != null) {
      // We are forced to copy the object because jest-haste-map
      // exposes the map as an immutable entity.
      moduleMap = copy(moduleMap);
      delete moduleMap[platform];
      if (Object.keys(moduleMap).length === 0) {
        this._hasteMap.map.delete(moduleName);
      } else {
        this._hasteMap.map.set(moduleName, moduleMap);
      }
    }

    const mockName = resolveMockName(filePath, this._callbacks);
    if (mockName !== null) {
      this._removeMock(mockName, relativeFilePath);
    }

    this._callbacks.recoverDuplicates(
      this._hasteMap,
      relativeFilePath,
      moduleName,
    );
  }

  // A watcher reports a deleted or moved directory as one event for the
  // directory, without events for the files that were in it.
  private _removeFilesIn(
    directoryPath: string,
    shouldRemove: (filePath: string) => boolean = () => true,
  ): void {
    const {rootDir} = this._callbacks;
    const relativeDirectory = fastPath.relative(rootDir, directoryPath);
    if (!this._hasTrackedFilesIn(relativeDirectory)) {
      return;
    }

    const prefix = relativeDirectory + path.sep;
    const trackedFiles = this._hasteMap.files
      .keys()
      .filter(relativeFilePath => relativeFilePath.startsWith(prefix))
      .toArray();

    for (const relativeFilePath of trackedFiles) {
      const filePath = fastPath.resolve(rootDir, relativeFilePath);
      if (shouldRemove(filePath)) {
        this._removeFileAndEmit(relativeFilePath, filePath);
      }
    }
  }

  // A directory can take the place of another directory, or of a file, without
  // an event for what was there before.
  private _removeReplacedFiles(directoryPath: string): void {
    const relativePath = fastPath.relative(
      this._callbacks.rootDir,
      directoryPath,
    );
    if (this._hasteMap.files.has(relativePath)) {
      this._removeFileAndEmit(relativePath, directoryPath);
    }
    this._removeFilesIn(directoryPath, filePath => !fs.existsSync(filePath));
  }

  private _removeFileAndEmit(relativeFilePath: string, filePath: string): void {
    this._copyHasteMapOncePerFrame();
    this._removeFile(relativeFilePath);
    this._pendingEventKeys.add(`delete:${filePath}:`);
    this._eventsQueue.push({filePath, stat: undefined, type: 'delete'});
  }

  private _hasTrackedFilesIn(relativeDirectory: string): boolean {
    if (this._fileCountByDirectory == null) {
      this._fileCountByDirectory = new Map();
      for (const relativeFilePath of this._hasteMap.files.keys()) {
        this._countFile(relativeFilePath, 1);
      }
    }
    return (this._fileCountByDirectory.get(relativeDirectory) ?? 0) > 0;
  }

  // `processFile` drops an unreadable file without passing through here, so a
  // count can stay too high. That costs a scan that finds nothing.
  private _countFile(relativeFilePath: string, change: 1 | -1): void {
    const counts = this._fileCountByDirectory;
    if (counts == null) {
      return;
    }
    let directory = path.dirname(relativeFilePath);
    while (directory !== '.' && directory !== path.dirname(directory)) {
      counts.set(directory, (counts.get(directory) ?? 0) + change);
      directory = path.dirname(directory);
    }
  }

  // A mock name can be claimed by several files. Dropping the name outright
  // when one of them goes loses the others until they change or Jest restarts.
  private _removeMock(mockName: string, relativeFilePath: string): void {
    const claimants = this._hasteMap.mockDuplicates.get(mockName);
    if (claimants != null) {
      // Copied because the previous frame's ChangeEvent still holds the old set.
      const remaining = new Set(claimants);
      remaining.delete(relativeFilePath);
      if (remaining.size === 0) {
        this._hasteMap.mockDuplicates.delete(mockName);
      } else {
        this._hasteMap.mockDuplicates.set(mockName, remaining);
      }
    }

    if (this._hasteMap.mocks.get(mockName) !== relativeFilePath) {
      // Another file owns the name, so there is nothing to replace.
      return;
    }

    // Claimants are recorded in the order they were processed and the last one
    // wins, so search from the end to land on the same file a rebuild would.
    // `files` has already had this path deleted, so a survivor found here is one
    // the haste map still tracks.
    const survivor = [
      ...(this._hasteMap.mockDuplicates.get(mockName) ?? []),
    ].findLast(candidate => this._hasteMap.files.has(candidate));

    if (survivor == null) {
      this._hasteMap.mocks.delete(mockName);
    } else {
      this._hasteMap.mocks.set(mockName, survivor);
    }
  }

  private _emitChange(): void {
    if (this._eventsQueue.length === 0) {
      return;
    }

    const {emit, hasListeners, rootDir} = this._callbacks;
    // `jest-core` starts to listen when every project is built.
    if (!hasListeners()) {
      this._keepLastEventPerPath();
      return;
    }

    this._mustCopy = true;
    this._pendingEventKeys.clear();
    const changeEvent: ChangeEvent = {
      eventsQueue: this._eventsQueue,
      hasteFS: new HasteFS({files: this._hasteMap.files, rootDir}),
      moduleMap: new HasteModuleMap({
        duplicates: this._hasteMap.duplicates,
        map: this._hasteMap.map,
        mocks: this._hasteMap.mocks,
        rootDir,
      }),
    };
    emit(changeEvent);
    this._eventsQueue = [];
  }

  // Some consumers never listen, so the queue must not grow with every event.
  private _keepLastEventPerPath(): void {
    const hasNewEvents = this._pendingEventKeys.size > 0;
    if (!hasNewEvents) {
      return;
    }

    this._pendingEventKeys.clear();
    const lastEvents = new Map(
      this._eventsQueue.map(event => [event.filePath, event]),
    );
    this._eventsQueue = lastEvents.values().toArray();
  }
}
