/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {dirname, extname} from 'node:path';
import {SyntheticModule} from 'node:vm';
import {findClosestPackageJson, readPackageCached} from './fileWalkers';

const runtimeSupportsVmModules = typeof SyntheticModule === 'function';

const cachedFileLookups = new Map<string, boolean>();
const cachedDirLookups = new Map<string, boolean>();
const cachedChecks = new Map<string, boolean>();
const cachedCommonjsChecks = new Map<string, boolean>();

export function clearCachedLookups(): void {
  cachedFileLookups.clear();
  cachedDirLookups.clear();
  cachedChecks.clear();
  cachedCommonjsChecks.clear();
}

export function isExplicitlyCommonjsPackage(modulePath: string): boolean {
  const pkgPath = findClosestPackageJson(dirname(modulePath));
  if (!pkgPath) {
    return false;
  }

  let isCommonjs = cachedCommonjsChecks.get(pkgPath);
  if (isCommonjs != null) {
    return isCommonjs;
  }

  try {
    isCommonjs = readPackageCached(pkgPath).type === 'commonjs';
  } catch {
    isCommonjs = false;
  }

  cachedCommonjsChecks.set(pkgPath, isCommonjs);
  return isCommonjs;
}

// A project passes the same array on every call.
const extensionsCacheKeys = new WeakMap<ReadonlyArray<string>, string>();

function extensionsCacheKey(extensionsToTreatAsEsm: Array<string>): string {
  let cacheKey = extensionsCacheKeys.get(extensionsToTreatAsEsm);
  if (cacheKey === undefined) {
    cacheKey = JSON.stringify(extensionsToTreatAsEsm);
    extensionsCacheKeys.set(extensionsToTreatAsEsm, cacheKey);
  }
  return cacheKey;
}

export default function cachedShouldLoadAsEsm(
  path: string,
  extensionsToTreatAsEsm: Array<string>,
): boolean {
  if (!runtimeSupportsVmModules) {
    return false;
  }

  // The answer depends on the extension list, and the cache is shared between
  // projects in a process - key on both so projects with different
  // `extensionsToTreatAsEsm` don't read each other's answers. JSON rather
  // than a delimiter join, so no legal extension value can collide.
  const cacheKey = `${extensionsCacheKey(extensionsToTreatAsEsm)}\0${path}`;
  let cachedLookup = cachedFileLookups.get(cacheKey);

  if (cachedLookup === undefined) {
    cachedLookup = shouldLoadAsEsm(path, extensionsToTreatAsEsm);
    cachedFileLookups.set(cacheKey, cachedLookup);
  }

  return cachedLookup;
}

// this is a bad version of what https://github.com/nodejs/modules/issues/393 would provide
function shouldLoadAsEsm(
  path: string,
  extensionsToTreatAsEsm: Array<string>,
): boolean {
  const extension = extname(path);

  if (extension === '.mjs' || extension === '.mts') {
    return true;
  }

  if (extension === '.cjs' || extension === '.cts') {
    return false;
  }

  if (extension !== '.js') {
    return extensionsToTreatAsEsm.includes(extension);
  }

  const cwd = dirname(path);

  let cachedLookup = cachedDirLookups.get(cwd);

  if (cachedLookup === undefined) {
    cachedLookup = cachedPkgCheck(cwd);
    cachedDirLookups.set(cwd, cachedLookup);
  }

  return cachedLookup;
}

function cachedPkgCheck(cwd: string): boolean {
  const pkgPath = findClosestPackageJson(cwd);
  if (!pkgPath) {
    return false;
  }

  let hasModuleField = cachedChecks.get(pkgPath);
  if (hasModuleField != null) {
    return hasModuleField;
  }

  try {
    const pkg = readPackageCached(pkgPath);
    hasModuleField = pkg.type === 'module';
  } catch {
    hasModuleField = false;
  }

  cachedChecks.set(pkgPath, hasModuleField);
  return hasModuleField;
}
