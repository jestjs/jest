/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {SyntheticModule, type Context as VMContext} from 'node:vm';
import {invariant} from 'jest-util';
import {noop} from '../helpers';
import type {CjsExportsCache} from './CjsExportsCache';

// Build a SyntheticModule from a plain exports record. The set of names and
// the value *references* are snapshotted at construction time, so later
// `exportsObject[k] = v` re-assignments or key add/delete won't leak into
// `evaluate()`. This is a shallow snapshot - mutating an exported object
// (`exportsObject.x.foo = ...`) is still observable through `setExport`.
export function syntheticFromExports(
  identifier: string,
  context: VMContext,
  exportsObject: Record<string, unknown>,
): SyntheticModule {
  const entries = Object.entries(exportsObject);
  return new SyntheticModule(
    entries.map(([key]) => key),
    function () {
      for (const [key, value] of entries) {
        this.setExport(key, value);
      }
    },
    {context, identifier},
  );
}

// `parseJson` is the importing realm's `JSON.parse` - a host-realm parse
// would hand the test objects whose prototype fails `instanceof Object`
// inside the VM context.
export function buildJsonSyntheticModule(
  jsonText: string,
  identifier: string,
  context: VMContext,
  parseJson: (text: string) => unknown,
): SyntheticModule {
  // The parse runs in the body so a parse error surfaces during evaluate(),
  // matching Node's native JSON-module semantics.
  return new SyntheticModule(
    ['default'],
    function () {
      this.setExport('default', parseJson(jsonText));
    },
    {context, identifier},
  );
}

type WasmImportMeta = ImportMeta & {
  instantiate: (imports: WebAssembly.Imports) => WebAssembly.Exports;
};

// A SyntheticModule has no dependencies, so a wasm module loads as source
// text: its imports then link and evaluate as edges of the module graph.
export function buildWasmModuleSource(wasmModule: WebAssembly.Module): string {
  const specifiers = [
    ...new Set(
      WebAssembly.Module.imports(wasmModule).map(({module}) => module),
    ),
  ];
  const exportNames = WebAssembly.Module.exports(wasmModule).map(
    ({name}) => name,
  );

  return [
    ...specifiers.map(
      (specifier, index) =>
        `import * as import${index} from ${JSON.stringify(specifier)};`,
    ),
    `const wasmExports = import.meta.instantiate({${specifiers
      .map((specifier, index) => `${JSON.stringify(specifier)}: import${index}`)
      .join(', ')}});`,
    ...exportNames.map(
      (name, index) =>
        `const export${index} = wasmExports[${JSON.stringify(name)}];\n` +
        `export {export${index} as ${JSON.stringify(name)}};`,
    ),
  ].join('\n');
}

export function initializeWasmImportMeta(
  meta: ImportMeta,
  wasmModule: WebAssembly.Module,
): void {
  (meta as WasmImportMeta).instantiate = imports =>
    new WebAssembly.Instance(wasmModule, imports).exports;
}

export function buildCoreSyntheticModule(
  moduleName: string,
  context: VMContext,
  requireCoreModule: (moduleName: string) => unknown,
): SyntheticModule {
  const required = requireCoreModule(moduleName) as Record<string, unknown>;
  // should identifier be `node://${moduleName}`?
  return syntheticFromExports(moduleName, context, {
    ...required,
    default: required,
  });
}

// Builds a SyntheticModule wrapping a CJS module's `module.exports` for
// import-from-ESM. Merges cjs-module-lexer's static export list with the
// runtime keys of the actual exports object (lexer can miss
// `Object.assign`-style patterns).
export function buildCjsAsEsmSyntheticModule(
  from: string,
  modulePath: string,
  context: VMContext,
  requireModuleOrMock: (from: string, moduleName: string) => unknown,
  cjsExportsCache: Pick<CjsExportsCache, 'getExportsOf'>,
): SyntheticModule {
  const cjs = requireModuleOrMock(from, modulePath);
  const parsedExports = cjsExportsCache.getExportsOf(from, modulePath);

  // CJS modules can legally set `module.exports` to `null` or a primitive.
  // Functions are also valid (e.g. `module.exports = fn; fn.helper = ...`).
  const cjsRecord =
    cjs !== null && (typeof cjs === 'object' || typeof cjs === 'function')
      ? cjs
      : null;

  const allCandidates = new Set([
    ...parsedExports,
    ...(cjsRecord ? Object.keys(cjsRecord) : []),
  ]);

  const cjsExports = [...allCandidates].filter(exportName => {
    // `default` and `module.exports` are handled separately below as the
    // whole module.exports.
    if (
      exportName === 'default' ||
      exportName === 'module.exports' ||
      cjsRecord == null
    ) {
      return false;
    }
    return Object.hasOwn(cjsRecord, exportName);
  });

  return new SyntheticModule(
    [...cjsExports, 'default', 'module.exports'],
    function () {
      if (cjsRecord != null) {
        for (const exportName of cjsExports) {
          this.setExport(exportName, Reflect.get(cjsRecord, exportName));
        }
      }
      // module.exports is the ESM default, matching Node's CJS-from-ESM behavior.
      // __esModule is not honored — see Node docs on named exports from CJS.
      this.setExport('default', cjs);
      this.setExport('module.exports', cjs);
    },
    {context, identifier: modulePath},
  );
}

// A registry entry for a module whose load threw: every later import adopts
// it and rethrows `failure`, the same object, without running the module again.
export function buildErroredSyntheticModule(
  failure: unknown,
  identifier: string,
  context: VMContext,
): SyntheticModule {
  const module = new SyntheticModule(
    [],
    () => {
      throw failure;
    },
    {context, identifier},
  );
  module.evaluate().catch(noop);
  invariant(
    module.status === 'errored',
    `Synthetic module ${identifier} did not evaluate synchronously (status="${module.status}"). This is a bug in Jest, please report it!`,
  );
  return module;
}

// A SyntheticModule starts in `'linked'` and the body runs synchronously even
// though `evaluate()` returns a Promise - return it sync so callers can store
// the actual module rather than a Promise that can poison the registry if
// microtask draining stalls.
export function evaluateSyntheticModule(
  module: SyntheticModule,
): SyntheticModule {
  module.evaluate().catch(noop);
  if (module.status === 'errored') {
    throw module.error;
  }
  invariant(
    module.status === 'evaluated',
    `Synthetic module ${module.identifier} did not evaluate synchronously (status="${module.status}"). This is a bug in Jest, please report it!`,
  );
  return module;
}
