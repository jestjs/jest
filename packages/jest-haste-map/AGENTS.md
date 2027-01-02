# `jest-haste-map` — agent notes

## What lives here

`jest-haste-map` crawls the file system, maintains an in-memory module map, and drives watch mode. `src/index.ts` is the orchestration entry point.

Key files to know:

- `lib/FileProcessor.ts` — `processFile` (worker dispatch, haste-id extraction, duplicate tracking) and `buildHasteMap` (initial build loop).
- `lib/CacheManager.ts` — v8 serialize/deserialize for the on-disk cache. **Sync I/O is intentional** — at haste-map's scale, async overhead adds no value and switching to `fs.promises` is not a free win.
- `lib/walk.ts` — shared `fdir`-backed directory walker used by the node crawler (`crawlers/node.ts` `find`). Exports `walk(opts, done): void` (callback-based) and `WalkOptions`, `WalkEntryKind`. `WalkOptions.statCache` is an optional `Map<string, Stats>` shared across per-root walks to skip redundant `lstat` calls. **Do not persist `statCache` beyond startup** — stale entries would be returned for files changed during the run. The sole call site (`find()`) creates a fresh cache and discards it after. `WalkOptions.extensions` is an optional `Set` of extensions without the dot; files with any other extension are dropped before the `lstat` call, and directories are kept. `WalkOptions.exclude` is called for files only: a pattern such as `/packages\/(?!keep\/)/` rejects the path of a directory and accepts files in it, so no directory is pruned on its answer. `WalkOptions.excludeDirectory` is called with the path of each directory, which ends in a separator, and a directory that it rejects is not read. `buildDirectoryIgnoreMatcher` (`lib/buildIgnoreMatcher.ts`) builds it from the ignore pattern, and only for a regex without `$`, `\b` or a lookahead: a match of such a regex on a directory path holds for every path below it. For any other pattern the crawler reads the ignored directories and drops their files. `WalkOptions.skipDirectories` names the directories that are not read (`node_modules` and the VCS folders in `find()`, the same ones `findNative` prunes).
- `watchers/ChangeQueue.ts` — 30 ms periodic flush (a `setInterval` that emits whatever has queued; it does not reset on activity the way a debounce would), copy-on-write for the live map, file-processing dispatch. Two separate guards drop repeats: a `Set<string>` of `type:path:mtime:size` keys discards duplicate events within a frame, and a direct comparison against the tracked `mtime` and size discards `change` events for files that were only accessed.
- `ModuleMap.ts` — `toJSON`/`fromJSON` are not just a cache concern: `jest-runner` serialises the module map into every test worker and rebuilds it there, so this pair is on the hot path of any parallel run and a serialization bug surfaces as a worker-side failure.
- `crawlers/watchman.ts` — fb-watchman with clock-based incremental updates. `crawlers/node.ts` — `findNative` (`find(1)` shell-out) + `find` (`fdir` via `lib/walk`); `forceNodeFilesystemAPI` gates shell-out vs `fdir`.
- `lib/findNestedWatchRoot.ts` — `watch-project` answers with an enclosing root that is already watched, and that root can ignore the project through `ignore_dirs`. When a directory between that root and the project has its own `.watchmanconfig`, the crawler and `WatchmanWatcher` both `watch` that directory and use it as the watch root. They must agree, because the clocks are keyed by watch root.
- Overlapping `roots` (e.g. `<rootDir>` together with `<rootDir>/src`) reach the crawlers as given. Watchman collapses them — `watch-project` maps both to one watch root, unless one has its own `.watchmanconfig` — but `find()` walks each root separately, so the shared subtree is traversed twice. The resulting map is still correct (entries are keyed by path relative to `rootDir`). `WalkOptions.statCache` is shared across the per-root walks, which spares some of the repeated `lstat` calls, but only best-effort: the walks run concurrently, so two of them can both miss a path before either has cached it. The traversal itself is always duplicated.
- `watchers/types.ts` — `IWatcher`, `WatcherOptions`, `WatcherCtor`. New backends must implement `IWatcher` and accept `(root: string, opts: WatcherOptions)`.
- `watchers/WatchmanWatcher.js` — watchman backend. `watchers/ParcelWatcher.ts` — `@parcel/watcher`-backed watcher used for all non-watchman paths; picks the native backend per platform (`fs-events`/`inotify`/`windows`; elsewhere the option is omitted so parcel resolves its own default). `opts.ignored` is handed to parcel's native matcher as a `RegExp`, which matches it against the path relative to the watched root — the same input `isFileIncluded` sees, but with **no leading separator**, so separator-anchored patterns never match the root's own entries (that is why the VCS globs are always appended, in both bare and `/**` forms). Only unflagged regexes qualify (parcel throws on any non-empty `.flags`), and only those without `$`, `\b` or a lookahead: parcel does not watch a directory whose path the regex matches, and such a pattern can match a directory and not the files in it (`packages/(?!keep/)` matches `packages/keep`). Of the rest, the sources C++ `std::regex` can't parse (lookbehind, named groups) reject at subscribe time — `ParcelWatcher` retries once without the regex. The in-process `_doIgnore`/`anymatch` check is the backstop in all fallback cases. With a regex that has `$`, `\b` or a lookahead, `_handleEvents` lets an ignored path through when it is deleted or is a directory, because files that the pattern accepts can be below it; an ignored file is still dropped after its `lstat`. Parcel's snapshot API (`writeSnapshot`/`getEventsSince`) is deliberately unused: nothing skips the fdir crawl. Parcel reports a created, moved or deleted directory as one event for the directory itself, with none for the files in it. A directory that replaces another one, or that is only touched, is also reported as one `create` or `update` of that path. For any such event, `ParcelWatcher` emits `add` for the directory, then walks it with `lib/walk` and emits `add` per file. `ChangeQueue` asks the ignore pattern about files only, so it handles these directory events also when the pattern rejects the directory's own path. It answers the directory's `add` by removing the tracked files under that path that no longer exist, and drops an `add` for a tracked file whose mtime and size are unchanged. For a deleted path outside the globs, it emits `delete` for that path, and `ChangeQueue` removes every tracked file under it. `WatchmanWatcher` gets per-file events from watchman and needs neither.

## Data model

`FileMetaData` is a positional 6-tuple; use the `H` constants from `src/constants.ts`:

| Index | Constant         | Value                          |
| ----- | ---------------- | ------------------------------ |
| 0     | `H.ID`           | haste module name              |
| 1     | `H.MTIME`        | mtime (ms)                     |
| 2     | `H.SIZE`         | file size                      |
| 3     | `H.VISITED`      | 0 = unprocessed, 1 = processed |
| 4     | `H.DEPENDENCIES` | NUL-delimited dep list string  |
| 5     | `H.SHA1`         | sha1 or null                   |

`InternalHasteMap.map` is `haste-id → {platform → [path, type]}`. `duplicates` tracks haste-id collisions. `clocks` persists watchman's incremental state.

## Hard rules

**Platform collision check is `=== 0`, not `=== 1`.** `FileProcessor` checks `Object.keys(moduleMap).length === 0` before deleting the whole module entry. The old `=== 1` incorrectly dropped surviving sibling entries. Don't revert it.

**`ChangeQueue` `stat` is required for add/change events.** The queue reads `stat.isDirectory()`, `stat.mtime.getTime()`, and `stat.size`. New watcher backends must supply `stat` (via `lstat` if the backend doesn't provide it). Delete events omit `stat` — that is correct.

**`WatchmanWatcher` ≠ parcel-watcher.** They both may use watchman internally but are independent codepaths. The watchman crawler stores a clock per watch root in `InternalHasteMap.clocks`. `WatchmanWatcher` subscribes from that clock (`getInitialClock`), so the subscription also reports what changed between the crawl and the subscribe; after a reconnect it subscribes from the clock of the last file list it got. A message without `files` (`state-enter`, `state-leave`) does not move that clock, since watchman can send it before the changes its clock covers. A restarted watchman server does not know that clock and reports every file it has as new, without the deleted ones; `WatchmanWatcher` marks those events (`isFreshInstance`), and `ChangeQueue` drops the unchanged files and the untracked files that the crawl skips (`node_modules`, unless `retainAllFiles` is set). When the crawl falls back to the node crawler, the clocks are cleared. `ParcelWatcher` keeps no persistent state, so it starts before the crawl: `HasteMap` keeps the paths of its events until the build is done, then compares each path with the map and passes the difference to `ChangeQueue`.

**`useWatchman`, `enableSymlinks`, `forceNodeFilesystemAPI` are flat fields on `InternalOptions`**, copied directly from the `Options` input in the constructor. Availability is decided by `lib/watchmanSockname.ts`'s `getWatchmanAvailability(cacheDirectory)` (memoized per process): it validates a cached socket path with a throwaway connect, else runs `watchman --no-pretty get-sockname` and caches the result next to the haste-map cache. Spawn failure (`ENOENT`) means "not installed" → silent node fallback; any other failure means "installed but broken" → the crawl still runs so the existing warn-and-retry path surfaces the error. The crawler skips fb-watchman's own `get-sockname` spawn via `connectClientToSockname`, which sets `WATCHMAN_SOCK` only for the synchronous `client.connect()` window. `_watchDuringBuild` goes through `shouldUseWatchman(useWatchman, cacheDirectory)`. When the watchman crawl fails, `crawl` calls `onWatchmanFailure` before the node crawl, and in watch mode `HasteMap` starts the `ParcelWatcher`s there, since a `WatchmanWatcher` would fail the same way.

**`enableSymlinks` guard** fires when `enableSymlinks && useWatchman`.

**`enableSymlinks`: never set fdir's `resolveSymlinks: true`.** It calls `realpath`, returning the resolved path — haste-map would then track the file under the wrong path. Symlinks must be included at their original link path; `walk()` uses `fs.stat` (follows the link) separately to get target metadata.

**Config wiring from jest-config to jest-haste-map:** `HasteMap.Options` fields come from two places in `ProjectConfig`: `haste.enableSymlinks` → `enableSymlinks`, `haste.forceNodeFilesystemAPI` → `forceNodeFilesystemAPI`. The `useWatchman` field comes from the caller (e.g. `jest-runtime` passes `options?.watchman`; `jest-core` passes `globalConfig.watchman`). If you add a new `haste.*` config key that needs to reach `HasteMap`, add it to `HasteConfig` in `jest-types/src/Config.ts`, `HasteConfig` schema in `jest-schemas/src/raw-types.ts`, `Defaults.ts` (if it has a default), `ValidConfig.ts` (both `initialOptions.haste` and `initialProjectOptions.haste`), and the `HasteMap.create(...)` call in `jest-runtime/src/index.ts`.

## Tests

`src/__tests__/index.test.js` is the large integration suite — mocks `ParcelWatcher`/`WatchmanWatcher`, drives events via `mockEmitters[root].emit('all', ...)`. Per-module tests live in `src/lib/__tests__/`, `src/watchers/__tests__/`, `src/crawlers/__tests__/`.

## Benchmark

Run it when you change `buildHasteMap`, how `processFile` handles files that are already processed, the node crawler, `lib/walk.ts`, `CacheManager`, `ChangeQueue` or `lib/dependencyExtractor.ts`:

```bash
node --allow-natives-syntax packages/jest-haste-map/__benchmarks__/test.mts 100000 build
node --allow-natives-syntax packages/jest-haste-map/__benchmarks__/test.mts 10000 crawl
node --allow-natives-syntax packages/jest-haste-map/__benchmarks__/test.mts 10000 watch
node --allow-natives-syntax packages/jest-haste-map/__benchmarks__/test.mts 1000 extract
```

The first argument is the number of files in the haste map. The optional second one picks a group of cases, all of them run without it:

- `build`: `buildHasteMap` in memory, with and without a removed file.
- `crawl`: `nodeCrawl` over generated files in a temporary directory, with the native `find` and with the Node walker. The argument counts the files that the crawl has to find. It writes about as many again that the crawl has to skip: in `node_modules`, by an ignore pattern and by extension. The native case is skipped where `find` is not supported, as on Windows. The cached cases start from the files of an earlier crawl, with none and with 1 % of them changed since. They use only the Node walker, because both walkers share the code that compares with the cache. The last case adds a tree of ignored directories with as many files again, as build output has.
- `cache`: `CacheManager.persist` and `CacheManager.read`.
- `watch`: `ChangeQueue` with a burst of events. After a restart of the Watchman server, that is an `add` for every file. After a `git checkout`, it is the events for 200 new directories and 15 removed ones, or fewer removed ones with fewer than 75 files.
- `extract`: the default dependency extractor, on a small and a large generated module. It ignores the number of files.

It loads `src` through Babel, so edits to this package need no build. The other packages load from `build/`, so run `yarn build:js` once first. Both `build` cases reuse one haste map between calls, which is only valid while `buildHasteMap` leaves an equivalent map behind.
