/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// Nested rather than keyed on one joined string: `require()` looks a module up
// on every call, and each joined key is a new string to build and hash.
export class SpecifierMap<T> {
  private readonly byImporter = new Map<string, Map<string, T>>();

  get(from: string, moduleName: string): T | undefined {
    return this.byImporter.get(from)?.get(moduleName);
  }

  set(from: string, moduleName: string, value: T): void {
    let byName = this.byImporter.get(from);
    if (byName === undefined) {
      byName = new Map();
      this.byImporter.set(from, byName);
    }
    byName.set(moduleName, value);
  }
}

/** What each importer's specifiers resolve to, under one set of options. */
export class ModuleLookups {
  /** Manual mocks, `null` when the specifier has none. */
  readonly mocks = new SpecifierMap<string | null>();
  readonly modules = new SpecifierMap<string>();
}
