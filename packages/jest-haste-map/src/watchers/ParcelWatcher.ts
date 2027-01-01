/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {EventEmitter} from 'node:events';
import * as path from 'node:path';
import type {
  AsyncSubscription,
  BackendType,
  Event as ParcelEvent,
  Options as ParcelOptions,
} from '@parcel/watcher';
import * as fs from 'graceful-fs';
import {matchesEveryPathBelow} from '../lib/buildIgnoreMatcher';
import {isIgnorableFileError} from '../lib/isIgnorableFileError';
import {VCS_DIRECTORIES} from '../lib/vcsDirectories';
import {walk} from '../lib/walk';
import {
  ADD_EVENT,
  ALL_EVENT,
  CHANGE_EVENT,
  DELETE_EVENT,
  createIgnoreMatcher,
  isFileIncluded,
} from './common';
import type {IWatcher, WatcherOptions} from './types';

// WatcherDriver always instantiates WatchmanWatcher directly when useWatchman
// is true, so the 'watchman' branch below is unreachable through normal Jest
// operation. It exists so ParcelWatcher can be used standalone (e.g. in tests
// or custom tooling) with watchman as the parcel backend.
function pickBackend(useWatchman: boolean): BackendType | undefined {
  if (useWatchman) {
    return 'watchman';
  }
  switch (process.platform) {
    case 'darwin':
      return 'fs-events';
    case 'linux':
      return 'inotify';
    case 'win32':
      return 'windows';
    default:
      // Jest only supports the three platforms above. Elsewhere, omit the
      // option so parcel's own default resolution picks the best compiled
      // backend
      return undefined;
  }
}

const VCS_DIRECTORY_NAMES = new Set(VCS_DIRECTORIES);

// Both forms are needed: the bare glob prunes the directory itself from
// parcel's initial scan, while the `/**` variant filters per-event paths —
// fs-events delivers paths inside the directory that only match the latter.
const VCS_IGNORE_GLOBS = VCS_DIRECTORIES.flatMap(name => [
  `**/${name}`,
  `**/${name}/**`,
]);

function neverIgnore(): boolean {
  return false;
}

const MAX_RESUBSCRIBE_ATTEMPTS = 3;
// Give transient conditions (fd exhaustion, inotify limits) a moment to
// clear instead of burning every attempt within milliseconds.
const RESUBSCRIBE_RETRY_DELAY = 1000;

// All watchers share one native backend, which parcel drops with its last
// subscription. A subscribe that overlaps that unsubscribe can get no events.
let lastResubscribe: Promise<void> = Promise.resolve();
const firstSubscribes = new Set<Promise<void>>();

// Another watcher can join the queue during the wait.
async function resubscribesToFinish(): Promise<void> {
  let awaited: Promise<void>;
  do {
    awaited = lastResubscribe;
    await awaited;
  } while (awaited !== lastResubscribe);
}

export class ParcelWatcher extends EventEmitter implements IWatcher {
  readonly root: string;
  private readonly _console: Console;
  private readonly _dot: boolean;
  private readonly _glob: ReadonlyArray<string>;
  private readonly _doIgnore: (path: string) => boolean;
  // Whether everything below an ignored path is ignored too.
  private readonly _ignoreHoldsBelow: boolean;
  private readonly _backend: BackendType | undefined;
  private _parcelIgnore: NonNullable<ParcelOptions['ignore']>;
  private _subscription: AsyncSubscription | null = null;
  private _closed = false;
  private readonly _firstSubscribe = Promise.withResolvers<void>();
  private _resubscribed: Promise<void> = Promise.resolve();
  private _resubscribeQueued = false;
  private _skipRetryDelay: (() => void) | undefined;

  constructor(root: string, opts: WatcherOptions) {
    super();
    this.root = path.resolve(root);
    this._console = opts.console;
    this._dot = opts.dot;
    this._glob = opts.glob;
    // Fallback for patterns parcel's native matcher can't take: flagged
    // regexes, and sources std::regex rejects or matches differently.
    this._doIgnore = createIgnoreMatcher(opts.ignored);
    this._backend = pickBackend(opts.useWatchman);
    // Parcel matches the pattern against the path relative to the watched
    // root, same as isFileIncluded does — but flags are unsupported. The VCS
    // globs are always appended: the path parcel matches has no leading
    // separator, so HasteMap's separator-anchored VCS alternation
    // (`/\.git/|…`) never matches the root's own `.git` directory.
    // Parcel does not watch a directory whose path the pattern matches.
    this._ignoreHoldsBelow =
      opts.ignored instanceof RegExp && matchesEveryPathBelow(opts.ignored);
    this._parcelIgnore =
      opts.ignored instanceof RegExp &&
      opts.ignored.flags === '' &&
      this._ignoreHoldsBelow
        ? [opts.ignored, ...VCS_IGNORE_GLOBS]
        : VCS_IGNORE_GLOBS;

    setImmediate(() => this._start());
  }

  private _parcelOpts(): ParcelOptions {
    return {backend: this._backend, ignore: this._parcelIgnore};
  }

  // close() ends with removeAllListeners(), and an 'error' emit without a
  // listener throws. Async work started before close() can still fail after
  // it (a hung subscribe finally rejecting, an in-flight lstat) — swallow
  // those instead of crashing the process.
  private _emitError(error: unknown): void {
    if (this._closed) {
      return;
    }
    this.emit('error', error);
  }

  // Parcel compiles the regex source with C++ std::regex, which rejects some
  // JS-valid constructs (lookbehind, named groups, \p{…}) at subscribe time.
  // There is no way to validate against std::regex from JS ahead of time, so
  // rejection is the signal: drop the regex (per-event filtering still happens
  // through _doIgnore) and retry with the VCS globs alone.
  private async _subscribe(): Promise<AsyncSubscription> {
    // Watch mode is the only consumer of the native binding — loading it with
    // the module would take down every jest run on platforms without a
    // prebuild. The build's lazy commonjs transform already defers top-level
    // imports, but that guarantee lives in build config; keep it in the code.
    const {subscribe} =
      require('@parcel/watcher') as typeof import('@parcel/watcher');
    try {
      return await subscribe(this.root, this._handleEvents, this._parcelOpts());
    } catch (error) {
      const rejectedPattern = this._parcelIgnore.find(
        pattern => pattern instanceof RegExp,
      );
      if (rejectedPattern == null) {
        throw error;
      }
      // The retry can also swallow failures unrelated to the regex, silently
      // costing the native-level ignore for the session — make it diagnosable.
      this._console.warn(
        `jest-haste-map: subscribing with the ignore pattern ${rejectedPattern} failed (${error}); ignored paths will still be watched and filtered in JS`,
      );
      this._parcelIgnore = VCS_IGNORE_GLOBS;
      return subscribe(this.root, this._handleEvents, this._parcelOpts());
    }
  }

  private _queueResubscribe(cause: Error): void {
    if (this._resubscribeQueued) {
      return;
    }
    this._resubscribeQueued = true;
    lastResubscribe = lastResubscribe.then(() => this._takeTurn(cause));
  }

  private async _takeTurn(cause: Error): Promise<void> {
    await Promise.all(firstSubscribes);
    if (this._closed) {
      return;
    }
    this._resubscribed = this._resubscribe(cause).catch(() => undefined);
    await this._resubscribed;
  }

  private async _resubscribe(cause: Error): Promise<void> {
    // Events occurring while the watcher is down are lost — they surface on
    // the next restart, when the startup crawl picks up the mtime changes.
    this._console.warn(
      `jest-haste-map: watch error (${cause}); re-subscribing. Changes made in the meantime are not detected until the next restart`,
    );
    const oldSubscription = this._subscription;
    this._subscription = null;
    try {
      await oldSubscription?.unsubscribe();
    } catch {}
    this._resubscribeQueued = false;
    if (this._closed) {
      return;
    }

    let lastError: unknown = cause;
    for (let attempt = 0; attempt < MAX_RESUBSCRIBE_ATTEMPTS; attempt++) {
      if (attempt > 0) {
        await new Promise<void>(resolve => {
          this._skipRetryDelay = resolve;
          setTimeout(resolve, RESUBSCRIBE_RETRY_DELAY).unref();
        });
        if (this._closed) {
          return;
        }
      }
      try {
        const subscription = await this._subscribe();
        if (this._closed) {
          await subscription.unsubscribe();
          return;
        }
        this._subscription = subscription;
        return;
      } catch (error) {
        if (this._closed) {
          return;
        }
        lastError = error;
      }
    }
    this._emitError(lastError);
  }

  private async _start(): Promise<void> {
    await resubscribesToFinish();
    if (this._closed) {
      return;
    }
    firstSubscribes.add(this._firstSubscribe.promise);
    try {
      const subscription = await this._subscribe();

      // WatcherDriver may time out and call close() while subscribe() was in
      // flight. Unsubscribe immediately rather than leaking the subscription.
      if (this._closed) {
        await subscription.unsubscribe();
        return;
      }
      this._subscription = subscription;

      this.emit('ready');
    } catch (error) {
      this._emitError(error);
    } finally {
      this._releaseFirstSubscribe();
    }
  }

  private _releaseFirstSubscribe(): void {
    firstSubscribes.delete(this._firstSubscribe.promise);
    this._firstSubscribe.resolve();
  }

  private _handleEvents = (
    err: Error | null,
    events: ReadonlyArray<ParcelEvent>,
  ) => {
    if (this._closed) {
      return;
    }
    if (err) {
      // Parcel tears the subscription down before it reports some errors, and
      // keeps it when FSEvents drops events. A new subscription covers both.
      this._queueResubscribe(err);
      return;
    }

    const eventPaths = new Set(events.map(event => event.path));
    const deletedPaths = new Set(
      events.filter(event => event.type === 'delete').map(event => event.path),
    );
    const existingPaths = eventPaths.difference(deletedPaths);

    for (const event of events) {
      const absPath = event.path;
      const relPath = path.relative(this.root, absPath);

      // An ignored path can be a directory with files that the pattern
      // accepts, unless the pattern holds for every path below a match.
      if (this._doIgnore(relPath) && this._ignoreHoldsBelow) {
        continue;
      }
      // With no globs, only the dot option applies.
      if (!isFileIncluded([], this._dot, neverIgnore, relPath)) {
        continue;
      }
      const matchesGlob = isFileIncluded(
        this._glob,
        this._dot,
        this._doIgnore,
        relPath,
      );

      if (event.type === 'delete') {
        // A path outside the globs can be a directory, whose delete is the only
        // event for its files. A parent's delete in the same batch covers it.
        if (matchesGlob || !this._hasAncestorIn(deletedPaths, absPath)) {
          this.emit(DELETE_EVENT, relPath, this.root);
          this.emit(ALL_EVENT, DELETE_EVENT, relPath, this.root);
        }
      } else {
        const type = event.type === 'create' ? ADD_EVENT : CHANGE_EVENT;
        fs.lstat(absPath, (error, stat) => {
          if (error) {
            if (!isIgnorableFileError(error)) {
              this._emitError(error);
            }
            return;
          }
          if (stat.isDirectory()) {
            if (!this._hasAncestorIn(existingPaths, absPath)) {
              // The directory can have replaced another one at the same path.
              this.emit(ALL_EVENT, ADD_EVENT, relPath, this.root, stat);
              this._emitFilesIn(absPath, eventPaths);
            }
            return;
          }
          if (!matchesGlob) {
            return;
          }

          this.emit(type, relPath, this.root, stat);
          this.emit(ALL_EVENT, type, relPath, this.root, stat);
        });
      }
    }
  };

  private _hasAncestorIn(paths: ReadonlySet<string>, absPath: string): boolean {
    let ancestor = path.dirname(absPath);
    while (ancestor.length > this.root.length) {
      if (paths.has(ancestor)) {
        return true;
      }
      ancestor = path.dirname(ancestor);
    }
    return false;
  }

  // A created or moved-in directory arrives as one event for the directory,
  // without events for the files already in it.
  private _emitFilesIn(
    directory: string,
    reportedPaths: ReadonlySet<string>,
  ): void {
    walk(
      {
        exclude: filePath => this._doIgnore(path.relative(this.root, filePath)),
        excludeDirectory: this._ignoreHoldsBelow
          ? directoryPath =>
              this._doIgnore(path.relative(this.root, directoryPath) + path.sep)
          : undefined,
        onEntry: (kind, filePath, stat) => {
          const relPath = path.relative(this.root, filePath);
          if (
            kind !== 'file' ||
            reportedPaths.has(filePath) ||
            !isFileIncluded(this._glob, this._dot, this._doIgnore, relPath)
          ) {
            return;
          }
          this.emit(ADD_EVENT, relPath, this.root, stat);
          this.emit(ALL_EVENT, ADD_EVENT, relPath, this.root, stat);
        },
        root: directory,
        skipDirectories: VCS_DIRECTORY_NAMES,
      },
      () => undefined,
    );
  }

  async close(): Promise<void> {
    this._closed = true;
    // The first subscribe can hang, and nothing may wait for it after this.
    this._releaseFirstSubscribe();
    this._skipRetryDelay?.();
    await this._resubscribed;
    await this._subscription?.unsubscribe();
    this._subscription = null;
    this.removeAllListeners();
  }
}
