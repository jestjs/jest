/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import * as fs from 'graceful-fs';
import {getTransformCacheDirectory} from '@jest/transform';
import type {Config} from '@jest/types';
import HasteMap from 'jest-haste-map';

const DAY = 24 * 60 * 60 * 1000;
const MAX_UNUSED_TIME = 30 * DAY;
const PRUNE_INTERVAL = DAY;
const UNFINISHED_PRUNE_INTERVAL = 60 * 60 * 1000;
const PRUNE_TIME_LIMIT = 1000;

const MARKER_NAME = 'jest-cache-last-pruned';
const TRANSFORM_CACHE = /^jest-transform-cache-([\w-]+)-[0-9a-f]{32}$/;
const EXPIRED_TRANSFORM_CACHE =
  /^jest-transform-cache-[\w-]+-[0-9a-f]{32}\.expired-\d+$/;
const CACHE_FILE =
  /^(?:haste-map-[\w-]+-[0-9a-f]{32}|perf-cache-([\w-]+))-[0-9a-f]{32}$/;

/**
 * Records that this run uses the caches of its projects, and removes the
 * caches of projects that no run has used for a long time.
 */
export default function pruneUnusedCaches(
  configs: Array<Config.ProjectConfig>,
): void {
  // A custom haste map decides where caches are and what they are called.
  if (configs.some(config => config.haste.hasteMapModulePath)) {
    return;
  }

  const now = Date.now();
  const directoriesToPrune = new Set<string>();

  for (const config of configs) {
    // Also without `cache`: source maps are still kept in this directory.
    markUsed(getTransformCacheDirectory(config), now);
    if (!config.cache) {
      continue;
    }

    markUsed(
      HasteMap.getCacheFilePath(
        config.cacheDirectory,
        `perf-cache-${config.id}`,
      ),
      now,
    );
    directoriesToPrune.add(config.cacheDirectory);
  }

  for (const directory of directoriesToPrune) {
    ignoreErrors(() => pruneDirectory(directory, now));
  }
}

// Maintaining caches is best effort and must not fail the run.
function ignoreErrors(action: () => void): void {
  try {
    action();
  } catch {}
}

function markUsed(cachePath: string, now: number): void {
  const time = new Date(now);
  ignoreErrors(() => fs.lutimesSync(cachePath, time, time));
}

function pruneDirectory(directory: string, now: number): void {
  const marker = path.join(directory, MARKER_NAME);
  const markerStats = fs.lstatSync(marker, {throwIfNoEntry: false});
  if (markerStats) {
    if (!markerStats.isFile() || now - markerStats.mtimeMs < PRUNE_INTERVAL) {
      return;
    }
    const time = new Date(now);
    fs.lutimesSync(marker, time, time);
  } else {
    fs.writeFileSync(marker, '', {flag: 'wx'});
  }

  const cutoff = now - MAX_UNUSED_TIME;
  const removals: Array<(deadline: number) => void> = [];
  const unusedTransformCaches = new Map<string, string>();
  const usedTransformCaches = new Set<string>();
  const usedPerfCaches = new Set<string | undefined>();

  for (const name of fs.readdirSync(directory)) {
    const entryPath = path.join(directory, name);
    const transformCache = TRANSFORM_CACHE.exec(name);
    const cacheFile = CACHE_FILE.exec(name);
    const isExpiredDirectory = EXPIRED_TRANSFORM_CACHE.test(name);
    if (!transformCache && !cacheFile && !isExpiredDirectory) {
      continue;
    }

    const stats = fs.lstatSync(entryPath, {throwIfNoEntry: false});
    // Skips symbolic links and anything else Jest didn't create.
    if (!stats || !(cacheFile ? stats.isFile() : stats.isDirectory())) {
      continue;
    }
    const isUnused = stats.mtimeMs < cutoff;

    if (transformCache) {
      if (isUnused) {
        unusedTransformCaches.set(entryPath, transformCache[1]);
      } else {
        usedTransformCaches.add(transformCache[1]);
      }
    } else if (cacheFile) {
      if (isUnused) {
        removals.push(() => fs.unlinkSync(entryPath));
      } else {
        usedPerfCaches.add(cacheFile[1]);
      }
    } else {
      removals.push(deadline => removeExpiredDirectory(entryPath, deadline));
    }
  }

  for (const [entryPath, id] of unusedTransformCaches) {
    // Versions of Jest that don't record use still rewrite the perf cache on
    // every run. When a project ran but none of its transform caches looks
    // used, such a version is probably using them.
    if (usedPerfCaches.has(id) && !usedTransformCaches.has(id)) {
      continue;
    }
    removals.push(deadline => {
      // Another run may have started to use it since the scan.
      if (!(fs.lstatSync(entryPath).mtimeMs < cutoff)) {
        return;
      }

      // A run that starts to use this cache from here on gets an empty
      // directory instead of one that is being removed.
      const expiredPath = `${entryPath}.expired-${now}`;
      fs.renameSync(entryPath, expiredPath);
      removeExpiredDirectory(expiredPath, deadline);
    });
  }

  const deadline = Date.now() + PRUNE_TIME_LIMIT;
  for (const remove of removals) {
    ignoreErrors(() => remove(deadline));
    if (Date.now() > deadline) {
      // Continue sooner, so that a large backlog doesn't take months.
      const time = new Date(now - PRUNE_INTERVAL + UNFINISHED_PRUNE_INTERVAL);
      fs.lutimesSync(marker, time, time);
      return;
    }
  }
}

function removeExpiredDirectory(directory: string, deadline: number): void {
  for (const name of fs.readdirSync(directory)) {
    fs.rmSync(path.join(directory, name), {force: true, recursive: true});
    if (Date.now() > deadline) {
      return;
    }
  }
  fs.rmdirSync(directory);
}
