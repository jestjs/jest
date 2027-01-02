/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import type {IHasteFS} from 'jest-haste-map';
import type {ResolveModuleConfig, default as Resolver} from 'jest-resolve';
import {type SnapshotResolver, isSnapshotPath} from 'jest-snapshot';

export type ResolvedModule = {
  file: string;
  dependencies: Array<string>;
};

export type InverseDependenciesOptions = {
  /**
   * Those of the given paths that were deleted. A module depends on one of
   * them if an import that can't be resolved points to its path.
   */
  deletedFiles?: ReadonlySet<string>;
  /** Files that every module accepted by `filter` depends on. */
  sharedDependencies?: ReadonlyArray<string>;
};

// Each path an import can name, mapped to the deleted file it would find.
const indexDeletedFiles = (files: Array<string>) => {
  const index = new Map<string, string>();
  for (const file of files) {
    const withoutExtension = file.slice(
      0,
      file.length - path.extname(file).length,
    );
    index.set(file, file);
    index.set(withoutExtension, file);
    if (path.basename(withoutExtension) === 'index') {
      index.set(path.dirname(file), file);
    }
  }
  return index;
};

/**
 * DependencyResolver is used to resolve the direct dependencies of a module or
 * to retrieve a list of all transitive inverse dependencies.
 */
export class DependencyResolver {
  private readonly _hasteFS: IHasteFS;
  private readonly _resolver: Resolver;
  private readonly _snapshotResolver: SnapshotResolver;

  constructor(
    resolver: Resolver,
    hasteFS: IHasteFS,
    snapshotResolver: SnapshotResolver,
  ) {
    this._resolver = resolver;
    this._hasteFS = hasteFS;
    this._snapshotResolver = snapshotResolver;
  }

  resolve(file: string, options?: ResolveModuleConfig): Array<string> {
    return this._resolve(file, options);
  }

  private _resolve(
    file: string,
    options?: ResolveModuleConfig,
    deletedFiles?: ReadonlyMap<string, string>,
  ): Array<string> {
    const dependencies = this._hasteFS.getDependencies(file);
    if (!dependencies) {
      return [];
    }

    const fallbackOptions: ResolveModuleConfig = {conditions: undefined};
    return dependencies.reduce<Array<string>>((acc, dependency) => {
      if (this._resolver.isCoreModule(dependency)) {
        return acc;
      }

      let resolvedDependency;
      try {
        resolvedDependency = this._resolver.resolveModule(
          file,
          dependency,
          options ?? fallbackOptions,
        );
      } catch {
        try {
          resolvedDependency = this._resolver.getMockModule(
            file,
            dependency,
            options ?? fallbackOptions,
          );
        } catch {
          // leave resolvedDependency as undefined if nothing can be found
        }
      }

      if (resolvedDependency == null) {
        if (deletedFiles?.size) {
          for (const candidate of this._resolver.getPossibleModulePaths(
            file,
            dependency,
          )) {
            const deletedFile = deletedFiles.get(candidate);
            if (deletedFile) {
              acc.push(deletedFile);
              break;
            }
          }
        }
        return acc;
      }

      acc.push(resolvedDependency);

      let resolvedMockDependency;
      // If we resolve a dependency, then look for a mock dependency
      // of the same name in that dependency's directory.
      try {
        resolvedMockDependency = this._resolver.getMockModule(
          resolvedDependency,
          path.basename(dependency),
          options ?? fallbackOptions,
        );
      } catch {
        // leave resolvedMockDependency as undefined if nothing can be found
      }

      if (resolvedMockDependency != null) {
        const dependencyMockDir = path.resolve(
          path.dirname(resolvedDependency),
          '__mocks__',
        );

        resolvedMockDependency = path.resolve(resolvedMockDependency);

        // make sure mock is in the correct directory
        if (dependencyMockDir === path.dirname(resolvedMockDependency)) {
          acc.push(resolvedMockDependency);
        }
      }

      return acc;
    }, []);
  }

  resolveInverseModuleMap(
    paths: Set<string>,
    filter: (file: string) => boolean,
    options?: ResolveModuleConfig,
    {deletedFiles, sharedDependencies = []}: InverseDependenciesOptions = {},
  ): Array<ResolvedModule> {
    if (paths.size === 0) {
      return [];
    }

    const collectModules = (
      related: Set<string>,
      moduleMap: Array<ResolvedModule>,
      changed: Set<string>,
    ) => {
      const visitedModules = new Set();
      const result: Array<ResolvedModule> = [];
      const initiallyChanged = changed;
      while (changed.size > 0) {
        changed = new Set(
          moduleMap.reduce<Array<string>>((acc, module) => {
            if (
              visitedModules.has(module.file) ||
              module.dependencies.every(dep => !changed.has(dep))
            ) {
              return acc;
            }

            const file = module.file;
            if (filter(file)) {
              result.push(module);
              related.delete(file);
            }
            visitedModules.add(file);
            acc.push(file);
            return acc;
          }, []),
        );
      }
      if (
        sharedDependencies.some(
          file => initiallyChanged.has(file) || visitedModules.has(file),
        )
      ) {
        for (const module of moduleMap) {
          if (visitedModules.has(module.file) || !filter(module.file)) {
            continue;
          }

          result.push(module);
          related.delete(module.file);
        }
      }

      return [
        ...result,
        ...[...related].map(file => ({dependencies: [], file})),
      ];
    };

    const relatedPaths = new Set<string>();
    const changed = new Set<string>();
    const deletedModules: Array<string> = [];
    for (const path of paths) {
      const exists = this._hasteFS.exists(path);
      if (!exists && !deletedFiles?.has(path)) {
        continue;
      }

      const isSnapshot = isSnapshotPath(path);
      const modulePath = isSnapshot
        ? this._snapshotResolver.resolveTestPath(path)
        : path;
      if (!exists) {
        if (!isSnapshot) {
          deletedModules.push(path);
          changed.add(path);
          continue;
        }
        if (!this._hasteFS.exists(modulePath)) {
          continue;
        }
      }
      changed.add(modulePath);
      if (filter(modulePath)) {
        relatedPaths.add(modulePath);
      }
    }
    if (changed.size === 0) {
      return [];
    }
    const deletedIndex =
      deletedModules.length > 0 ? indexDeletedFiles(deletedModules) : null;
    const modules: Array<ResolvedModule> = Array.from(
      this._hasteFS.getAbsoluteFileIterator(),
      file => ({
        dependencies: deletedIndex
          ? this._resolve(file, options, deletedIndex)
          : this.resolve(file, options),
        file,
      }),
    );
    return collectModules(relatedPaths, modules, changed);
  }

  resolveInverse(
    paths: Set<string>,
    filter: (file: string) => boolean,
    options?: ResolveModuleConfig,
    inverseOptions?: InverseDependenciesOptions,
  ): Array<string> {
    return this.resolveInverseModuleMap(
      paths,
      filter,
      options,
      inverseOptions,
    ).map(module => module.file);
  }
}
