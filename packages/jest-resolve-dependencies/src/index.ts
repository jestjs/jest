/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {IHasteFS} from 'jest-haste-map';
import type {ResolveModuleConfig, default as Resolver} from 'jest-resolve';
import {type SnapshotResolver, isSnapshotPath} from 'jest-snapshot';

export type ResolvedModule = {
  file: string;
  dependencies: Array<string>;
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
        return acc;
      }

      acc.push(resolvedDependency);

      // Look for the manual mock like `jest-runtime` does: by name, then by path.
      let mockPath: string | null = null;
      try {
        mockPath = this._resolver.getMockModule(
          file,
          dependency,
          options ?? fallbackOptions,
        );
      } catch {
        // leave mockPath as null if nothing can be found
      }
      mockPath ??= this._resolver.resolveMockPath(resolvedDependency);

      if (
        mockPath !== null &&
        mockPath !== resolvedDependency &&
        this._hasteFS.exists(mockPath)
      ) {
        acc.push(mockPath);
      }

      return acc;
    }, []);
  }

  resolveInverseModuleMap(
    paths: Set<string>,
    filter: (file: string) => boolean,
    options?: ResolveModuleConfig,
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
      return [
        ...result,
        ...[...related].map(file => ({dependencies: [], file})),
      ];
    };

    const relatedPaths = new Set<string>();
    const changed = new Set<string>();
    for (const path of paths) {
      if (!this._hasteFS.exists(path)) {
        continue;
      }

      const modulePath = isSnapshotPath(path)
        ? this._snapshotResolver.resolveTestPath(path)
        : path;
      changed.add(modulePath);
      if (filter(modulePath)) {
        relatedPaths.add(modulePath);
      }
    }
    if (changed.size === 0) {
      return [];
    }
    const modules: Array<ResolvedModule> = Array.from(
      this._hasteFS.getAbsoluteFileIterator(),
      file => ({
        dependencies: this.resolve(file, options),
        file,
      }),
    );
    return collectModules(relatedPaths, modules, changed);
  }

  resolveInverse(
    paths: Set<string>,
    filter: (file: string) => boolean,
    options?: ResolveModuleConfig,
  ): Array<string> {
    return this.resolveInverseModuleMap(paths, filter, options).map(
      module => module.file,
    );
  }
}
