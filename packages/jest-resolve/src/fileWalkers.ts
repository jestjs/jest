/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {basename, dirname, resolve} from 'node:path';
import * as fs from 'graceful-fs';
import type {ResolverFactory} from 'unrs-resolver';
import {tryRealpath} from 'jest-util';
import type {PackageJSON} from './types';

// One factory per resolve-options shape (~2 per run: cjs/esm conditions).
// Creating a factory is a ~5µs NAPI construction, so reuse beats a
// clone-per-resolution; clones share one underlying fs cache.
const unrsResolvers = new Map<string, ResolverFactory>();

export function getResolver(key: string): ResolverFactory | undefined {
  return unrsResolvers.get(key);
}

export function getAnyResolver(): ResolverFactory | undefined {
  const [firstResolver] = unrsResolvers.values();
  return firstResolver;
}

export function setResolver(key: string, resolver: ResolverFactory): void {
  unrsResolvers.set(key, resolver);
}

export function clearFsCache(): void {
  // The factories share one underlying cache, but clearing each keeps this
  // correct if that ever changes.
  for (const resolver of unrsResolvers.values()) {
    resolver.clearCache();
  }
  unrsResolvers.clear();
  preserveSymlinks = undefined;
  checkedPaths.clear();
  checkedRealpathPaths.clear();
  packageContents.clear();
}

let preserveSymlinks: boolean | undefined;

/**
 * Whether Node was started with `--preserve-symlinks` / `NODE_PRESERVE_SYMLINKS`.
 *
 * @see https://nodejs.org/api/cli.html#--preserve-symlinks
 */
export function shouldPreserveSymlinks(): boolean {
  preserveSymlinks ??= detectPreserveSymlinks();
  return preserveSymlinks;
}

function detectPreserveSymlinks(): boolean {
  if (
    // on only when exactly `1`
    process.env.NODE_PRESERVE_SYMLINKS === '1' ||
    // matched exactly so `--preserve-symlinks-main` (entry point only) is excluded
    process.execArgv.includes('--preserve-symlinks')
  ) {
    return true;
  }

  return (process.env.NODE_OPTIONS ?? '')
    .split(/\s+/)
    .includes('--preserve-symlinks');
}

enum IPathType {
  FILE = 1,
  DIRECTORY = 2,
  OTHER = 3,
}
const checkedPaths = new Map<string, IPathType>();
function statSyncCached(path: string): IPathType {
  const result = checkedPaths.get(path);
  if (result != null) {
    return result;
  }

  let stat;
  try {
    stat = fs.statSync(path, {throwIfNoEntry: false});
  } catch (error: any) {
    if (!(error && (error.code === 'ENOENT' || error.code === 'ENOTDIR'))) {
      throw error;
    }
  }

  if (stat) {
    if (stat.isFile() || stat.isFIFO()) {
      checkedPaths.set(path, IPathType.FILE);
      return IPathType.FILE;
    }
    if (stat.isDirectory()) {
      checkedPaths.set(path, IPathType.DIRECTORY);
      return IPathType.DIRECTORY;
    }
  }

  checkedPaths.set(path, IPathType.OTHER);
  return IPathType.OTHER;
}

const checkedRealpathPaths = new Map<string, string>();
function realpathCached(path: string): string {
  let result = checkedRealpathPaths.get(path);

  if (result != null) {
    return result;
  }

  result = tryRealpath(path);

  checkedRealpathPaths.set(path, result);

  if (path !== result) {
    // also cache the result in case it's ever referenced directly - no reason to `realpath` that as well
    checkedRealpathPaths.set(result, result);
  }

  return result;
}

const packageContents = new Map<string, PackageJSON>();
export function readPackageCached(path: string): PackageJSON {
  let result = packageContents.get(path);

  if (result != null) {
    return result;
  }

  result = JSON.parse(fs.readFileSync(path, 'utf8')) as PackageJSON;

  packageContents.set(path, result);

  return result;
}

// adapted from
// https://github.com/lukeed/escalade/blob/2477005062cdbd8407afc90d3f48f4930354252b/src/sync.js
// to use cached `fs` calls
export function findClosestPackageJson(start: string): string | undefined {
  let dir = resolve('.', start);
  if (!isDirectory(dir)) {
    dir = dirname(dir);
  }

  while (true) {
    // A package without a `package.json` doesn't get the type of the project.
    if (basename(dir) === 'node_modules') {
      return undefined;
    }

    const pkgJsonFile = resolve(dir, './package.json');
    const hasPackageJson = isFile(pkgJsonFile);

    if (hasPackageJson) {
      return pkgJsonFile;
    }

    const prevDir = dir;
    dir = dirname(dir);

    if (prevDir === dir) {
      return undefined;
    }
  }
}

/*
 * helper functions
 */
export function isFile(file: string): boolean {
  return statSyncCached(file) === IPathType.FILE;
}

export function isDirectory(dir: string): boolean {
  return statSyncCached(dir) === IPathType.DIRECTORY;
}

export function realpathSync(file: string): string {
  return realpathCached(file);
}
