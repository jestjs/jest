/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {
  SourceTextModule,
  type SyntheticModule,
  type Context as VMContext,
  type Module as VMModule,
} from 'node:vm';
import stripBOM from 'strip-bom';
import type {JestEnvironment, JestImportMeta} from '@jest/environment';
import {invariant, isError, isPromise} from 'jest-util';
import {noop} from '../helpers';
import type {CjsExportsCache} from './CjsExportsCache';
import {EsmGraphTimer} from './EsmGraphTimer';
import type {FileCache} from './FileCache';
import type {ImportTimer} from './ImportTimer';
import type {JestGlobals} from './JestGlobals';
import type {MockDecision, MockState} from './MockState';
import {CjsParseError} from './ModuleExecutor';
import type {ModuleRegistries} from './ModuleRegistries';
import {type Resolution, isWasm} from './Resolution';
import type {TestState} from './TestState';
import type {TransformCache, TransformOptions} from './TransformCache';
import type {CoreModuleProvider} from './cjsRequire';
import {parseDataUri} from './dataUri';
import {decodeRelativeSpecifier} from './decodeRelativeSpecifier';
import {ImportAttributeValidator} from './importAttributes';
import type {
  ESModule,
  ImportAttributes,
  JestModule,
  ModuleRegistry,
} from './moduleTypes';
import {
  runtimeSupportsVmModules,
  supportsSyncEvaluate,
} from './nodeCapabilities';
import {
  buildCjsAsEsmSyntheticModule,
  buildCoreSyntheticModule,
  buildErroredSyntheticModule,
  buildJsonSyntheticModule,
  buildWasmModuleSource,
  evaluateSyntheticModule,
  initializeWasmImportMeta,
  syntheticFromExports,
} from './syntheticBuilders';

interface VMModuleWithAsyncGraph extends VMModule {
  hasAsyncGraph?: () => boolean;
  hasTopLevelAwait?: () => boolean;
  moduleRequests?: ReadonlyArray<{
    specifier: string;
    attributes: ImportAttributes;
    phase?: string;
  }>;
  linkRequests?: (deps: ReadonlyArray<VMModule>) => void;
  instantiate?: () => void;
}

// `'sync-required'` is `require(esm)` (must be loaded synchronously, throw a
// typed error on edges that would normally bail). `'sync-preferred'` is the
// fast path for `await import()` (try sync; fall back to the legacy async
// loader on any unsupported edge).
export type SyncEsmMode = 'sync-preferred' | 'sync-required';

// How far a load takes the root of a graph.
type GraphTarget = 'linked' | 'evaluated';

// Returned by sync-graph methods when a dependency or condition prevents
// synchronous loading. Callers propagate it upward; the top-level
// `tryLoadGraphSync` caller falls back to the legacy async path.
export const LOAD_ASYNC = 'load-async' as const;
type LoadAsync = typeof LOAD_ASYNC;

type WorklistEntry = {
  cacheKey: string;
  modulePath: string;
};

type ActiveSyncWalk = {
  registry: Map<string, JestModule>;
  keys: Set<string>;
  rootKey: string;
  scratch: Map<string, ScratchEntry>;
  activeCjsKey: string | null;
  cjsAncestors: Set<string> | null;
};

// Work discovered during resolution whose build executes user code, deferred
// until the whole graph has resolved - Node reports resolution and
// import-attribute errors before executing anything. A CJS dep executes its
// body when built (the export-name merge needs the runtime exports object);
// a factory-less mock decision (automock or manual __mocks__) executes the
// real module to collect metadata.
type PendingCjsBuild = {
  cacheKey: string;
  modulePath: string;
  referencingIdentifier: string;
};

type PendingMockBuild = {
  from: string;
  moduleID: string;
  specifierPath: string;
};

type PendingBuilds = {
  cjs: Array<PendingCjsBuild>;
  // Every key ever pushed to `cjs` in this walk. A file stays out of the
  // scratch until it is built, so each import of it looks like the first one.
  queuedCjsKeys: Set<string>;
  mocks: Array<PendingMockBuild>;
};

type ResolvedSyncSpecifier = {
  cacheKey: string;
  enqueue: WorklistEntry | null;
  modulePath: string;
};

// Source-text entries carry their dep cacheKeys (used for `linkRequests`).
// `'prelinked'` covers everything that arrives already linked - mocks, core,
// JSON, @jest/globals, plus modules adopted from the registry, which
// may be `SourceTextModule`s rather than `SyntheticModule`s - so it never
// appears in the link-requests pass.
type ScratchEntry =
  | {
      kind: 'source';
      cacheKey: string;
      module: VMModuleWithAsyncGraph;
      deps: Array<string>;
    }
  // Mock entries set `excludeFromRegistry`: they are served from the
  // module-mock registry, and committing them to the ESM registry would leak
  // their module IDs into surfaces keyed by it, like `require.cache`.
  | {
      kind: 'prelinked';
      cacheKey: string;
      module: VMModuleWithAsyncGraph;
      excludeFromRegistry?: true;
    };

// `SourceTextModule#hasAsyncGraph()` lets us prove a graph is sync-evaluable.
// `SyntheticModule` does not expose it but is by definition sync (the user
// callback is sync), so treat its absence as "not async".
function moduleHasAsyncGraph(module: VMModuleWithAsyncGraph): boolean {
  return typeof module.hasAsyncGraph === 'function'
    ? module.hasAsyncGraph()
    : false;
}

// Mirrors Node's `require(esm)` error code so user catches work uniformly.
function makeRequireAsyncError(
  modulePath: string,
  detail: string,
): NodeJS.ErrnoException {
  const error: NodeJS.ErrnoException = new Error(
    `require() cannot be used to load ES Module ${modulePath}: ${detail}`,
  );
  error.code = 'ERR_REQUIRE_ASYNC_MODULE';
  return error;
}

// Node satisfies a source-phase request (`import source` / `import.source()`,
// used for WebAssembly) by attaching the compiled `WebAssembly.Module` to the
// target module via the internal `ModuleWrap#setModuleSourceObject`. `node:vm`
// exposes no equivalent - no option on `SyntheticModule`, no method on
// `vm.Module` - so the phase cannot be implemented here until it does.
// Without this check V8 fails at `instantiate()` with a bare "Source phase
// import object is not defined" SyntaxError pointing at Jest internals.
function makeSourcePhaseUnsupportedError(
  specifier: string,
  referencingIdentifier: string,
): NodeJS.ErrnoException {
  const error: NodeJS.ErrnoException = new SyntaxError(
    `Jest cannot load '${specifier}' (imported from ${referencingIdentifier}): source phase imports ('import source' / 'import.source()') are not supported, because node:vm has no way to provide a module source object.`,
  );
  error.code = 'ERR_SOURCE_PHASE_NOT_DEFINED';
  return error;
}

function makeRequireCycleError(
  modulePath: string,
  requiredFrom: string | undefined,
): NodeJS.ErrnoException {
  const fromPart = requiredFrom === undefined ? '' : ` (from ${requiredFrom})`;
  const error: NodeJS.ErrnoException = new Error(
    `Cannot require() ES Module ${modulePath} in a cycle.${fromPart} A cycle involving require(esm) is not allowed to maintain invariants mandated by the ECMAScript specification. Try making at least part of the dependency in the graph lazily loaded.`,
  );
  error.code = 'ERR_REQUIRE_CYCLE_MODULE';
  return error;
}

const urlSchemeRegex = /^[A-Z][A-Z0-9+.-]*:/i;

const ESM_TRANSFORM_OPTIONS: TransformOptions = {
  isInternalModule: false,
  supportsDynamicImport: true,
  supportsExportNamespaceFrom: true,
  supportsStaticESM: true,
  supportsTopLevelAwait: true,
};

type SplitSpecifier = {
  pathOrSpecifier: string;
  suffix: string;
};

// The scheme is case-insensitive and the authority is optional, so
// `file:/tmp/a.mjs` and `FILE:///tmp/a.mjs` are the same URL as
// `file:///tmp/a.mjs` - all three have to reach `fileURLToPath` rather than
// the package resolver.
const fileSchemeRegex = /^file:/i;

// A `?` or `#` in an import specifier is a query/fragment delimiter, never a
// filename character: the fragment starts at the first `#`, the query at the
// first `?` before it. `data:` URIs pass through whole - their `?`/`#` belong
// to the URI payload. A leading `#` opens a package-imports specifier rather
// than a fragment, so the scan starts past it and the rest of the string
// splits as usual - `#lib/a.mjs?v=2` resolves `#lib/a.mjs` and carries `?v=2`
// onto the target, the same instance Node's wildcard substitution produces.
function splitQueryAndFragment(specifier: string): SplitSpecifier {
  if (specifier.startsWith('data:')) {
    return {pathOrSpecifier: specifier, suffix: ''};
  }
  if (fileSchemeRegex.test(specifier)) {
    const url = new URL(specifier);
    return {
      pathOrSpecifier: fileURLToPath(url),
      suffix: url.search + url.hash,
    };
  }
  const scanFrom = specifier.startsWith('#') ? 1 : 0;
  const hashIndex = specifier.indexOf('#', scanFrom);
  const beforeFragment =
    hashIndex === -1 ? specifier : specifier.slice(0, hashIndex);
  const queryIndex = beforeFragment.indexOf('?', scanFrom);
  const splitIndex = queryIndex === -1 ? hashIndex : queryIndex;
  if (splitIndex === -1) {
    return {
      pathOrSpecifier: decodeRelativeSpecifier(specifier),
      suffix: '',
    };
  }
  return {
    pathOrSpecifier: decodeRelativeSpecifier(specifier.slice(0, splitIndex)),
    suffix: specifier.slice(splitIndex),
  };
}

// ESM registry keys are serialized URLs, matching Node's per-URL module
// instancing: `?a`/`?a` share an instance while `?b`, `#frag` and the plain
// form are all distinct. Reading the suffix back off `search`/`hash` applies
// the normalization Node's resolver applies: non-ASCII and spaces
// percent-encode, and an empty `?` or `#` drops out, so `./a.mjs?` names the
// same instance as `./a.mjs`.
function fileCacheKey(modulePath: string, suffix: string): string {
  const baseUrl = pathToFileURL(modulePath);
  if (suffix === '') return baseUrl.href;
  const url = new URL(suffix, baseUrl);
  return baseUrl.href + url.search + url.hash;
}

function makeUnknownBuiltinError(specifier: string): NodeJS.ErrnoException {
  const error: NodeJS.ErrnoException = new Error(
    `No such built-in module: ${specifier}`,
  );
  error.code = 'ERR_UNKNOWN_BUILTIN_MODULE';
  return error;
}

// Two characters at least: a single letter before the colon is a Windows
// drive, which jest-resolve accepts as a path.
const unsupportedUrlSchemeRegex = /^(?!file:)[a-z][\d+.a-z-]+:/i;

// jest-resolve reports every failed resolution as `MODULE_NOT_FOUND`, the
// code of `require()`. An `import` that fails in Node carries these codes.
function toImportResolutionError(error: unknown, specifier: string): unknown {
  if (
    !isError(error) ||
    (error as NodeJS.ErrnoException).code !== 'MODULE_NOT_FOUND'
  ) {
    return error;
  }
  if (specifier.startsWith('node:')) {
    return makeUnknownBuiltinError(specifier);
  }
  const scheme = unsupportedUrlSchemeRegex.exec(specifier);
  if (scheme) {
    const unsupported: NodeJS.ErrnoException = new Error(
      `Only URLs with a scheme in: file and data are supported by the default ESM loader. Received protocol '${scheme[0].toLowerCase()}'`,
    );
    unsupported.code = 'ERR_UNSUPPORTED_ESM_URL_SCHEME';
    return unsupported;
  }
  (error as NodeJS.ErrnoException).code = 'ERR_MODULE_NOT_FOUND';
  return error;
}

// Every builtin has a `node:`-prefixed spelling, but not every builtin has a
// bare one - `node:sea`, `node:sqlite`, `node:test` and `node:test/reporters`
// exist only with the prefix. Prefixing is therefore the total direction.
function canonicalCoreSpecifier(specifier: string): string {
  return specifier.startsWith('node:') ? specifier : `node:${specifier}`;
}

export interface EsmLoaderOptions {
  resolution: Resolution;
  fileCache: FileCache;
  transformCache: TransformCache;
  registries: ModuleRegistries;
  mockState: MockState;
  environment: JestEnvironment;
  cjsExportsCache: CjsExportsCache;
  coreModule: CoreModuleProvider;
  jestGlobals: JestGlobals;
  shouldLoadAsEsm: (modulePath: string) => boolean;
  containsModuleSyntax: (source: string, filename: string) => boolean;
  requireModule: (from: string, moduleName: string) => unknown;
  requireModuleOrMock: (from: string, moduleName: string) => unknown;
  testState: TestState;
  testPath: string;
  importTimer?: ImportTimer;
}

export class EsmLoader {
  private readonly resolution: Resolution;
  private readonly fileCache: FileCache;
  private readonly transformCache: TransformCache;
  private readonly registries: ModuleRegistries;
  private readonly mockState: MockState;
  private readonly environment: JestEnvironment;
  private readonly cjsExportsCache: CjsExportsCache;
  private readonly coreModule: CoreModuleProvider;
  private readonly jestGlobals: JestGlobals;
  private readonly shouldLoadAsEsm: (modulePath: string) => boolean;
  private readonly containsModuleSyntax: (
    source: string,
    filename: string,
  ) => boolean;
  private readonly requireModule: (from: string, moduleName: string) => unknown;
  private readonly requireModuleOrMock: (
    from: string,
    moduleName: string,
  ) => unknown;
  private readonly testState: TestState;
  private readonly testPath: string;
  private readonly importTimer: ImportTimer | undefined;
  private readonly requireFacades = new WeakMap<ESModule, ESModule>();
  private readonly importAttributeValidator = new ImportAttributeValidator();
  // Depth of automock-metadata loads in progress. Generation loads the real
  // module, whose graph must not recurse into generating its own deps: a
  // cycle back into an in-progress generation would link against an empty
  // placeholder mock. See `mockDecisionServable`.
  private generatingMockDepth = 0;
  // Every cacheKey popped by a sync walk that is still on the stack. Walks
  // nest (a CJS body executing mid-walk can require() an unrelated or sibling
  // ESM module), so this is a stack of one entry per walk rather than a single
  // Set. While a walk is executing a CJS dependency, `activeCjsKey` records
  // which dep is running and `cjsAncestors` lazily caches the modules that
  // transitively import it so non-ancestor siblings in the same graph can be
  // require()d and adopted. Each walk records the registry it ran against: an
  // isolation overlay or an automock scratch registry is a separate instance
  // space, so a key match across registries is a fresh build, not a cycle.
  private readonly activeSyncWalks: Array<ActiveSyncWalk> = [];
  // Used only by the legacy async path; deletable when min-Node ≥ v24.9
  // (delete the block at the bottom of this file too - eslint/tsc will
  // surface anything else that becomes unused).
  private readonly linkingMap = new WeakMap<JestModule, Promise<unknown>>();
  private readonly evaluatingMap = new WeakMap<JestModule, Promise<void>>();
  private readonly staticDependencies = new WeakMap<
    VMModule,
    Array<VMModule>
  >();

  constructor(options: EsmLoaderOptions) {
    this.resolution = options.resolution;
    this.fileCache = options.fileCache;
    this.transformCache = options.transformCache;
    this.registries = options.registries;
    this.mockState = options.mockState;
    this.environment = options.environment;
    this.cjsExportsCache = options.cjsExportsCache;
    this.coreModule = options.coreModule;
    this.jestGlobals = options.jestGlobals;
    this.shouldLoadAsEsm = options.shouldLoadAsEsm;
    this.containsModuleSyntax = options.containsModuleSyntax;
    this.requireModule = options.requireModule;
    this.requireModuleOrMock = options.requireModuleOrMock;
    this.testState = options.testState;
    this.testPath = options.testPath;
    this.importTimer = options.importTimer;
  }

  // `'load-async'` means the sync graph could not be completed — a concurrent
  // `await import()` is mid-flight, a dependency is async-only, etc. Surface
  // as ERR_REQUIRE_ESM with actionable context.
  requireEsmModule<T>(
    modulePath: string,
    requiredFrom?: string,
    isRequireActual = false,
    moduleName?: string,
    isManualMock = false,
  ): T {
    // The graph walk (and the mock decision below) resolves synchronously.
    // With an async-only configured resolver that silently falls back to the
    // default resolver, missing every user mapping - throw the same typed
    // error an async-only transformer gets.
    //
    // The guard sits here, after `CjsLoader` has already resolved the entry:
    // sync require() resolution falls back to the default resolver for CJS
    // targets too, and gating all of require() would break configs where
    // that fallback resolves correctly. A name only the async resolver can
    // map therefore still fails as unresolvable before ESM handling starts.
    if (!this.resolution.canResolveSync()) {
      throw makeRequireAsyncError(
        modulePath,
        'the configured resolver is async-only',
      );
    }
    if (!isRequireActual) {
      const from = requiredFrom ?? modulePath;
      const {shouldMock, moduleID} = this.mockState.shouldMockEsmSync(
        from,
        moduleName && this.mockState.hasRequestedPathEsmMock(from, moduleName)
          ? moduleName
          : modulePath,
      );
      if (
        shouldMock &&
        this.mockDecisionServable(moduleID) &&
        !this.cjsUnmockBlocksGeneratedMock(
          from,
          moduleName ?? modulePath,
          modulePath,
          moduleID,
        )
      ) {
        return this.requireResultFromModule(
          this.requireMockedEsmModule(from, modulePath, moduleID),
        ) as T;
      }
    }
    // A node module manual mock picked up without `jest.mock()` reuses the
    // instance loaded outside an isolation block, as `CjsLoader` does for a
    // CJS manual mock. As for a cached root in `loadGraphSync`, a module with
    // top-level await (loaded outside by `import`) still cannot be required.
    const outer = isManualMock
      ? this.registries.getOuterEsmModule(modulePath)
      : undefined;
    if (outer) {
      if (moduleHasAsyncGraph(outer)) {
        throw makeRequireAsyncError(outer.identifier, 'top-level await');
      }
      return this.requireResultFromModule(outer) as T;
    }
    const module = this.tryLoadGraphSync(
      modulePath,
      '',
      'sync-required',
      requiredFrom,
    );
    if (module === LOAD_ASYNC) {
      const error: NodeJS.ErrnoException = new Error(
        `Cannot require() ES Module ${modulePath} synchronously: it is currently being loaded by a concurrent \`import()\`. Await that import before calling require(), or import this module instead of requiring it.`,
      );
      error.code = 'ERR_REQUIRE_ESM';
      throw error;
    }
    return this.requireResultFromModule(module) as T;
  }

  // Mirrors Node's `populateCJSExportsFromESM`: a `'module.exports'` named
  // export wins outright; a module without a `default` export - or one that
  // defines its own `__esModule`, which users may set to override tooling
  // detection - hands back the raw namespace. Everything else gets a facade
  // namespace carrying `__esModule: true`, so transpiled consumers that pick
  // `mod.__esModule ? mod.default : mod` see require()d real ESM as ESM.
  requireResultFromModule(module: ESModule): unknown {
    const namespace = module.namespace as Record<string, unknown>;
    if ('module.exports' in namespace) {
      return namespace['module.exports'];
    }
    // The facade needs `linkRequests`/`instantiate` and a synchronously
    // settling evaluate - the capabilities `require(esm)` itself is gated on.
    // Below that gate this is reached only through `require.cache` reads,
    // which keep handing out the raw namespace.
    if (
      !supportsSyncEvaluate ||
      module.status !== 'evaluated' ||
      !('default' in namespace) ||
      '__esModule' in namespace
    ) {
      return namespace;
    }
    return this.requireFacadeFor(module).namespace;
  }

  // The require(esm) counterpart of `importMockSync`: produce the mock as an
  // evaluated module outside any walk. `importMockSync` handles instance
  // reuse and factory invocation; a fresh synthetic arrives `'linked'`
  // (evaluation normally belongs to the walk's cascade), so evaluate it here.
  // Entry for Runtime's CJS mock machinery when the decision to mock was
  // already made on the CJS side (explicit `jest.mock` or automock): serve
  // the mock without re-consulting the ESM decision maps, which know nothing
  // about CJS registrations.
  requireEsmMock<T>(from: string, moduleName: string, modulePath: string): T {
    return this.requireResultFromModule(
      this.requireMockedEsmModule(
        from,
        moduleName,
        this.mockState.findRequestedPathCjsMock(from, moduleName) ??
          this.getRequiredEsmMockId(from, moduleName, modulePath),
        modulePath,
      ),
    ) as T;
  }

  private getRequiredEsmMockId(
    from: string,
    moduleName: string,
    modulePath: string,
  ): string {
    // Prefer the ID an `import` of the same name produces - it also carries
    // any root manual-mock path, so require() and import share one mock
    // instance. The path-derived ID stays for conditional packages whose
    // condition sets diverge: those genuinely reference different files.
    try {
      return this.mockState.getEsmModuleId(
        from,
        this.resolution.resolveEsm(from, moduleName) === modulePath
          ? moduleName
          : modulePath,
      );
    } catch {
      return this.mockState.getEsmModuleId(from, modulePath);
    }
  }

  private requireMockedEsmModule(
    from: string,
    moduleName: string,
    moduleID: string,
    resolvedPath?: string,
  ): ESModule {
    const scratch = new Map<string, ScratchEntry>();
    const mocked = this.importMockSync(
      from,
      moduleName,
      moduleID,
      this.getContext(),
      scratch,
      'sync-required',
      resolvedPath,
    );
    invariant(
      mocked !== LOAD_ASYNC,
      'importMockSync must throw rather than bail in sync-required mode. This is a bug in Jest, please report it!',
    );
    const module = scratch.get(mocked.cacheKey)!.module;
    if (module.status === 'evaluated') {
      return module;
    }
    const evaluated = this.evaluateLinkedModule(module, 'sync-required');
    invariant(
      evaluated !== LOAD_ASYNC,
      'evaluateLinkedModule must throw rather than bail in sync-required mode. This is a bug in Jest, please report it!',
    );
    return evaluated;
  }

  // Node builds the facade as a real source-text module rather than a copy or
  // a Proxy - re-exporting keeps the original's bindings live and enumerable
  // with no per-access overhead. The original is already evaluated and the
  // facade body has no top-level await, so evaluation completes synchronously.
  private requireFacadeFor(module: ESModule): ESModule {
    const cached = this.requireFacades.get(module);
    if (cached) return cached;
    const facade: VMModuleWithAsyncGraph = new SourceTextModule(
      "export * from 'original';\nexport {default} from 'original';\nexport const __esModule = true;",
      {
        context: this.getContext(),
        identifier: `jest-require-facade:${module.identifier}`,
      },
    );
    invariant(
      typeof facade.linkRequests === 'function' &&
        typeof facade.instantiate === 'function',
      'linkRequests/instantiate unavailable on the require facade',
    );
    facade.linkRequests([module]);
    facade.instantiate();
    facade.evaluate().catch(noop);
    invariant(
      facade.status === 'evaluated',
      `Expected the require facade for ${module.identifier} to evaluate synchronously, but its status is "${facade.status}". This is a bug in Jest, please report it!`,
    );
    this.requireFacades.set(module, facade);
    return facade;
  }

  // Public for unit-test access. Production callers reach the sync graph
  // through `requireEsmModule` (sync require entry) or via `loadEsmModule`
  // (the legacy async entry, which first-tries this).
  tryLoadGraphSync(
    rootPath: string,
    rootSuffix: string,
    mode: SyncEsmMode,
    requiredFrom?: string,
  ): ESModule | LoadAsync {
    return this.loadGraphSync(
      rootPath,
      rootSuffix,
      mode,
      'evaluated',
      requiredFrom,
    );
  }

  // With the target `'linked'` no ESM body runs: the root comes back `'linked'`
  // or already `'evaluated'`. A graph with top-level await commits `'linked'`
  // before the `'evaluated'` target bails, so the async evaluation reuses it.
  private loadGraphSync(
    rootPath: string,
    rootSuffix: string,
    mode: SyncEsmMode,
    target: GraphTarget,
    requiredFrom?: string,
  ): ESModule | LoadAsync {
    this.testState.throwIfTornDown(
      'You are trying to `import` a file after the Jest environment has been torn down.',
    );

    const registry = this.registries.getActiveEsmRegistry();
    const {cacheKey: rootKey, modulePath: canonicalRootPath} =
      this.canonicalizeRoot(rootPath, rootSuffix);

    const cached = registry.get(rootKey);
    if (cached) {
      if (cached instanceof Promise) return LOAD_ASYNC;
      // The legacy `loadEsmModule` source-text branch does `registry.set`
      // while the `SourceTextModule` is still `'unlinked'` (link runs later
      // in `linkAndEvaluateModule`); accessing `.namespace` on a non-evaluated
      // module throws `ERR_VM_MODULE_STATUS`. So: reuse `'evaluated'`,
      // rethrow `'errored'`, evaluate `'linked'` (already instantiated, just
      // never evaluated), and bail on everything still being linked.
      if (cached.status === 'evaluated') {
        if (mode === 'sync-required' && moduleHasAsyncGraph(cached)) {
          throw makeRequireAsyncError(cached.identifier, 'top-level await');
        }
        return cached as ESModule;
      }
      if (cached.status === 'errored') throw cached.error;
      if (cached.status === 'linked') {
        return target === 'linked'
          ? (cached as ESModule)
          : this.evaluateLinkedModule(cached, mode);
      }
      // `'unlinked'` / `'linking'` / `'evaluating'`. When the key belongs to
      // a walk still on the stack this is a require() of a module whose own
      // evaluation is in progress - a cycle, not a concurrent import().
      if (mode === 'sync-required' && this.isInActiveWalk(rootKey, registry)) {
        throw makeRequireCycleError(canonicalRootPath, requiredFrom);
      }
      return LOAD_ASYNC;
    }

    // A require() targeting an ancestor of the currently executing CJS dep (or
    // any uncommitted module when a mock factory calls require()) is a cycle;
    // Node throws ERR_REQUIRE_CYCLE_MODULE here. A non-ancestor sibling is
    // allowed to run its own nested walk and commit to the registry, after
    // which the outer walk adopts the committed instance. A dynamic import()
    // of the same shape is a legal ESM cycle, so `'sync-preferred'` is exempt.
    if (
      mode === 'sync-required' &&
      this.isRequireRootBlocked(rootKey, registry)
    ) {
      throw makeRequireCycleError(canonicalRootPath, requiredFrom);
    }

    if (this.transformCache.hasMutex(rootKey)) return LOAD_ASYNC;

    const context = this.getContext();
    const scratch = new Map<string, ScratchEntry>();
    const worklist: Array<WorklistEntry> = [
      {cacheKey: rootKey, modulePath: canonicalRootPath},
    ];

    const activeWalk = new Set<string>();
    this.activeSyncWalks.push({
      activeCjsKey: null,
      cjsAncestors: null,
      keys: activeWalk,
      registry,
      rootKey,
      scratch,
    });
    // Only a graph that loads at once can be measured.
    const graphTimer =
      target === 'evaluated' &&
      this.importTimer &&
      path.isAbsolute(canonicalRootPath)
        ? new EsmGraphTimer(this.importTimer, rootKey, canonicalRootPath)
        : undefined;
    let loaded: ESModule | LoadAsync | undefined;
    try {
      const root = this.walkGraphSync({
        activeWalk,
        context,
        graphTimer,
        mode,
        registry,
        rootKey,
        scratch,
        worklist,
      });
      if (
        target === 'linked' ||
        root === LOAD_ASYNC ||
        root.status === 'evaluated'
      ) {
        loaded = root;
      } else {
        if (!moduleHasAsyncGraph(root)) {
          graphTimer?.evaluateImports(scratch);
        }
        loaded = this.evaluateLinkedModule(root, mode);
      }
      return loaded;
    } finally {
      this.activeSyncWalks.pop();
      if (loaded === LOAD_ASYNC) {
        graphTimer?.discard();
      } else {
        graphTimer?.end(loaded ? 1 : 0);
      }
    }
  }

  // Node resolves a core specifier with a query or fragment as a builtin
  // lookup of the whole string, which no builtin matches.
  private canonicalizeRoot(
    rootPath: string,
    rootSuffix: string,
  ): WorklistEntry {
    if (this.resolution.isCoreModule(rootPath)) {
      const canonical = canonicalCoreSpecifier(rootPath);
      if (rootSuffix !== '') {
        throw makeUnknownBuiltinError(canonical + rootSuffix);
      }
      return {cacheKey: canonical, modulePath: canonical};
    }
    if (rootPath.startsWith('data:')) {
      const canonical = new URL(rootPath).href;
      return {cacheKey: canonical, modulePath: canonical};
    }
    return {cacheKey: fileCacheKey(rootPath, rootSuffix), modulePath: rootPath};
  }

  private isInActiveWalk(
    cacheKey: string,
    registry: Map<string, JestModule>,
  ): boolean {
    return this.activeSyncWalks.some(
      walk => walk.registry === registry && walk.keys.has(cacheKey),
    );
  }

  private getCjsAncestors(walk: ActiveSyncWalk): Set<string> {
    walk.cjsAncestors ??= this.collectAncestors(
      walk.activeCjsKey!,
      walk.scratch,
    );
    return walk.cjsAncestors;
  }

  private isRequireRootBlocked(
    rootKey: string,
    registry: Map<string, JestModule>,
  ): boolean {
    return this.activeSyncWalks.some(walk => {
      if (walk.registry !== registry) return false;
      if (walk.activeCjsKey !== null) {
        return this.getCjsAncestors(walk).has(rootKey);
      }
      return walk.keys.has(rootKey);
    });
  }

  // An outer walk's blocked modules (the ancestors of its executing CJS dep,
  // or its root and any currently evaluating module) map to modules Node would
  // report as `'evaluating'` when a mid-walk require()'s graph reaches back to
  // them - Node throws ERR_REQUIRE_CYCLE_MODULE there. The current walk (the
  // last stack entry) is excluded: a dep matching its own root is a static ESM
  // cycle, which is legal.
  private isDepBlockedByOuterWalk(
    cacheKey: string,
    registry: ModuleRegistry | Map<string, JestModule>,
  ): boolean {
    return this.activeSyncWalks.slice(0, -1).some(walk => {
      if (walk.registry !== registry) return false;
      if (walk.activeCjsKey !== null) {
        return this.getCjsAncestors(walk).has(cacheKey);
      }
      if (walk.rootKey === cacheKey) return true;
      const cached = registry.get(cacheKey) as JestModule | undefined;
      return (
        cached !== undefined &&
        !(cached instanceof Promise) &&
        cached.status === 'evaluating' &&
        walk.keys.has(cacheKey)
      );
    });
  }

  private collectAncestors(
    targetKey: string,
    scratch: Map<string, ScratchEntry>,
  ): Set<string> {
    const reverseDeps = new Map<string, Array<string>>();
    for (const entry of scratch.values()) {
      if (entry.kind !== 'source') continue;
      for (const depKey of entry.deps) {
        let parents = reverseDeps.get(depKey);
        if (!parents) {
          parents = [];
          reverseDeps.set(depKey, parents);
        }
        parents.push(entry.cacheKey);
      }
    }
    const ancestors = new Set<string>([targetKey]);
    const stack = [targetKey];
    while (stack.length > 0) {
      const current = stack.pop()!;
      const parents = reverseDeps.get(current);
      if (!parents) continue;
      for (const parent of parents) {
        if (ancestors.has(parent)) continue;
        ancestors.add(parent);
        stack.push(parent);
      }
    }
    return ancestors;
  }

  // A require() fired from a CJS body executing mid-walk can run a nested
  // walk that builds and commits modules this walk has also scratched but
  // not committed (scratch entries are invisible to the nested walk).
  // Adopt the committed instances: linking and evaluating our own copies
  // would evaluate those modules a second time and leave this graph holding
  // different instances than the registry serves everyone else. A dynamic
  // import() cannot race the walk the same way - the walk never awaits, so
  // an import()'s continuation only runs after the walk has settled and
  // committed, where it finds the finished entries.
  private adoptCommittedScratchEntries(
    scratch: Map<string, ScratchEntry>,
    registry: Map<string, JestModule>,
  ): void {
    for (const [cacheKey, entry] of scratch) {
      const committed = registry.get(cacheKey);
      if (
        !committed ||
        committed instanceof Promise ||
        // Prelinked entries adopted from the registry (or committed eagerly,
        // like @jest/globals synthetics) already hold the registry's module.
        committed === entry.module
      ) {
        continue;
      }
      if (committed.status === 'errored') throw committed.error;
      if (committed.status === 'evaluated' || committed.status === 'linked') {
        scratch.set(cacheKey, {
          cacheKey,
          kind: 'prelinked',
          module: committed,
        });
      }
    }
  }

  private walkGraphSync({
    rootKey,
    activeWalk,
    worklist,
    scratch,
    registry,
    context,
    graphTimer,
    mode,
  }: {
    rootKey: string;
    activeWalk: Set<string>;
    worklist: Array<WorklistEntry>;
    scratch: Map<string, ScratchEntry>;
    registry: Map<string, JestModule>;
    context: VMContext;
    graphTimer: EsmGraphTimer | undefined;
    mode: SyncEsmMode;
  }): ESModule | LoadAsync {
    // CJS deps build only once the worklist has drained, so every resolution
    // and import-attribute error in the graph surfaces before any CJS body
    // executes - as in Node, where a graph that fails to resolve runs
    // nothing. A build whose file turns out to hold unmarked ESM syntax
    // re-enters the worklist, which can in turn discover more CJS deps.
    // Node evaluates these bodies interleaved with the ESM bodies in
    // post-order; here they run before the ESM bodies, in the order that
    // traversal reaches them - see the divergences list in
    // docs/ECMAScriptModules.md.
    const pendingBuilds: PendingBuilds = {
      cjs: [],
      mocks: [],
      queuedCjsKeys: new Set(),
    };
    const confirmedCjsBuilds: Array<PendingCjsBuild> = [];
    let confirmedCjsBuildsAreSorted = true;
    while (
      worklist.length > 0 ||
      pendingBuilds.cjs.length > 0 ||
      pendingBuilds.mocks.length > 0 ||
      confirmedCjsBuilds.length > 0
    ) {
      if (worklist.length === 0 && pendingBuilds.cjs.length > 0) {
        // Classify without executing: a pending file that turns out to hold
        // unmarked ESM syntax re-enters the worklist, and its subgraph can
        // still fail to resolve - so no CJS body may run until every pending
        // is confirmed. The probe compiles the same transformed source the
        // build would; explicitly-CJS parse failures defer to the build so
        // the canonical compile error surfaces.
        const pending = pendingBuilds.cjs.shift()!;
        graphTimer?.startStep(pending.cacheKey, pending.modulePath);
        if (this.isUnmarkedEsm(pending.modulePath)) {
          worklist.push({
            cacheKey: pending.cacheKey,
            modulePath: pending.modulePath,
          });
        } else {
          confirmedCjsBuilds.push(pending);
          confirmedCjsBuildsAreSorted = false;
        }
        continue;
      }
      if (worklist.length === 0 && pendingBuilds.mocks.length > 0) {
        // Generation runs after this graph resolves, but each mock's
        // metadata load evaluates its own real-module graph as it goes - a
        // later pending mock whose real graph fails to load does not undo an
        // earlier one's execution. Preflighting every mock target's graph
        // would need a resolve-only walker mode; documented as a divergence
        // instead.
        const pending = pendingBuilds.mocks.shift()!;
        graphTimer?.startStep(pending.moduleID);
        const mocked = this.importMockSync(
          pending.from,
          pending.specifierPath,
          pending.moduleID,
          context,
          scratch,
          mode,
        );
        if (mocked === LOAD_ASYNC) return LOAD_ASYNC;
        continue;
      }
      if (worklist.length === 0) {
        // Resolution is complete - executing the confirmed CJS bodies is
        // safe. A build can still surface a CjsParseError; that file
        // re-enters the worklist like any other unmarked-ESM fallback.
        if (!confirmedCjsBuildsAreSorted) {
          this.sortByEvaluationOrder(confirmedCjsBuilds, rootKey, scratch);
          confirmedCjsBuildsAreSorted = true;
        }
        const pending = confirmedCjsBuilds.shift()!;
        graphTimer?.startStep(pending.cacheKey, pending.modulePath);
        const currentWalk = this.activeSyncWalks.at(-1)!;
        currentWalk.activeCjsKey = pending.cacheKey;
        try {
          const committed = this.tryCommitSynthetic(
            pending.cacheKey,
            registry,
            scratch,
            () =>
              this.buildCjsAsEsmSyntheticModule(
                pending.referencingIdentifier,
                pending.modulePath,
                context,
              ),
          );
          if (!committed) return LOAD_ASYNC;
        } catch (error) {
          if (!(error instanceof CjsParseError)) {
            this.commitCjsFailure(pending, error, context, registry);
            throw error;
          }
          if (this.resolution.isExplicitlyCommonjs(pending.modulePath)) {
            throw error.cause;
          }
          worklist.push({
            cacheKey: pending.cacheKey,
            modulePath: pending.modulePath,
          });
        } finally {
          currentWalk.activeCjsKey = null;
          currentWalk.cjsAncestors = null;
        }
        continue;
      }
      const {cacheKey, modulePath} = worklist.pop()!;
      activeWalk.add(cacheKey);
      if (scratch.has(cacheKey)) continue;

      // Registry first, mutex second. `'unlinked'` / `'linking'` /
      // `'evaluating'` mean the legacy path is mid-flight on this dep;
      // plugging an unlinked module into the parent's `linkRequests` would
      // fail Node's link cascade, so bail. `'linked'` is adoptable: it is
      // already instantiated, so the root's evaluate cascade runs its body.
      const fromRegistry = registry.get(cacheKey);
      if (fromRegistry instanceof Promise) return LOAD_ASYNC;
      if (fromRegistry) {
        if (fromRegistry.status === 'errored') throw fromRegistry.error;
        if (
          fromRegistry.status !== 'evaluated' &&
          fromRegistry.status !== 'linked'
        ) {
          return LOAD_ASYNC;
        }
        scratch.set(cacheKey, {
          cacheKey,
          kind: 'prelinked',
          module: fromRegistry,
        });
        continue;
      }
      if (this.transformCache.hasMutex(cacheKey)) return LOAD_ASYNC;

      graphTimer?.startEsmStep(cacheKey, modulePath);
      if (this.resolution.isCoreModule(modulePath)) {
        scratch.set(cacheKey, {
          cacheKey,
          kind: 'prelinked',
          module: buildCoreSyntheticModule(modulePath, context, name =>
            this.coreModule.require(name),
          ),
        });
        continue;
      }

      if (modulePath.startsWith('data:')) {
        const built = this.buildSyncDataUriEntry({
          cacheKey,
          context,
          mode,
          pendingBuilds,
          registry,
          scratch,
          specifier: modulePath,
          worklist,
        });
        if (built === LOAD_ASYNC) return LOAD_ASYNC;
        scratch.set(cacheKey, built);
        continue;
      }

      if (isWasm(modulePath)) {
        const wasmEntry = this.buildSyncWasmEntry({
          bytes: this.fileCache.readFileBuffer(modulePath),
          cacheKey,
          context,
          identifier: modulePath,
          mode,
          pendingBuilds,
          registry,
          scratch,
          worklist,
        });
        if (wasmEntry === LOAD_ASYNC) return LOAD_ASYNC;
        scratch.set(cacheKey, wasmEntry);
        continue;
      }

      if (!this.transformCache.canTransformSync(modulePath)) {
        if (mode === 'sync-required') {
          throw makeRequireAsyncError(
            modulePath,
            'a configured transformer is async-only',
          );
        }
        return LOAD_ASYNC;
      }

      if (modulePath.endsWith('.json')) {
        scratch.set(cacheKey, {
          cacheKey,
          kind: 'prelinked',
          module: this.buildJsonModule(
            this.transformCache.transformJson(
              modulePath,
              ESM_TRANSFORM_OPTIONS,
            ),
            modulePath,
            context,
          ),
        });
        continue;
      }

      const transformedCode = this.transformCache.transform(
        modulePath,
        ESM_TRANSFORM_OPTIONS,
      );

      const entry = this.buildSyncSourceEntry({
        cacheKey,
        code: transformedCode,
        context,
        identifier: modulePath,
        initializeImportMeta: meta => {
          const metaUrl = cacheKey;
          meta.url = metaUrl;
          meta.filename = modulePath;
          meta.dirname = path.dirname(modulePath);
          meta.resolve = (specifier, parent: string | URL = metaUrl) => {
            const parentPath = fileURLToPath(parent);
            return this.resolveForImportMeta(parentPath, specifier);
          };
          meta.main = modulePath === this.testPath;
          (meta as JestImportMeta).jest =
            this.jestGlobals.jestObjectFor(modulePath);
        },
        mode,
        pendingBuilds,
        registry,
        scratch,
        worklist,
      });
      if (entry === LOAD_ASYNC) return LOAD_ASYNC;

      scratch.set(cacheKey, entry);
    }
    graphTimer?.endStep();

    this.adoptCommittedScratchEntries(scratch, registry);

    for (const entry of scratch.values()) {
      if (entry.kind !== 'source') continue;
      const depModules = entry.deps.map(depKey => {
        const depEntry = scratch.get(depKey);
        invariant(
          depEntry,
          `Sync ESM graph missing dep ${depKey} for ${entry.cacheKey}. This is a bug in Jest, please report it!`,
        );
        return depEntry.module;
      });
      invariant(
        typeof entry.module.linkRequests === 'function',
        `linkRequests unavailable on ${entry.cacheKey}`,
      );
      entry.module.linkRequests(depModules);
      this.staticDependencies.set(entry.module, depModules);
    }

    const rootEntry = scratch.get(rootKey);
    invariant(rootEntry, 'Sync ESM graph missing root entry');
    const rootModule = rootEntry.module;

    if (rootEntry.kind === 'source') {
      invariant(
        typeof rootModule.instantiate === 'function',
        'instantiate unavailable on root',
      );
      rootModule.instantiate();

      if (mode === 'sync-required' && moduleHasAsyncGraph(rootModule)) {
        let culprit = rootModule.identifier;
        for (const entry of scratch.values()) {
          if (
            entry.kind === 'source' &&
            typeof entry.module.hasTopLevelAwait === 'function' &&
            entry.module.hasTopLevelAwait()
          ) {
            culprit = entry.module.identifier;
            break;
          }
        }
        throw makeRequireAsyncError(
          rootModule.identifier,
          culprit === rootModule.identifier
            ? 'top-level await'
            : `a dependency uses top-level await (${culprit})`,
        );
      }
    }

    for (const entry of scratch.values()) {
      if (entry.kind === 'prelinked' && entry.excludeFromRegistry) continue;
      if (!registry.has(entry.cacheKey)) {
        registry.set(entry.cacheKey, entry.module);
      }
    }

    return rootModule;
  }

  // Node evaluates a graph depth-first in import order, so the CJS bodies
  // run in the order that traversal first reaches them.
  private sortByEvaluationOrder(
    builds: Array<PendingCjsBuild>,
    rootKey: string,
    scratch: Map<string, ScratchEntry>,
  ): void {
    const rank = new Map<string, number>();
    const stack = [rootKey];
    while (stack.length > 0) {
      const cacheKey = stack.pop()!;
      if (rank.has(cacheKey)) continue;
      rank.set(cacheKey, rank.size);
      const entry = scratch.get(cacheKey);
      if (entry?.kind === 'source') {
        stack.push(...entry.deps.toReversed());
      }
    }
    const unreached = rank.size;
    builds.sort(
      (a, b) =>
        (rank.get(a.cacheKey) ?? unreached) -
        (rank.get(b.cacheKey) ?? unreached),
    );
  }

  // Node runs an imported CJS module once even when its body throws: the
  // failure stays cached and a later import rethrows the same error.
  private commitCjsFailure(
    failed: {cacheKey: string; modulePath: string},
    error: unknown,
    context: VMContext,
    registry: ModuleRegistry | Map<string, JestModule>,
  ): void {
    registry.set(
      failed.cacheKey,
      buildErroredSyntheticModule(error, failed.modulePath, context),
    );
  }

  // An explicitly CommonJS file stays with the build, which surfaces its
  // compile error.
  private isUnmarkedEsm(modulePath: string): boolean {
    if (
      path.extname(modulePath) === '.node' ||
      this.resolution.isExplicitlyCommonjs(modulePath) ||
      !this.transformCache.canTransformSync(modulePath)
    )
      return false;
    return this.containsModuleSyntax(
      this.transformCache.transform(modulePath, undefined),
      modulePath,
    );
  }

  // A module sits in the registry linked-but-unevaluated when a walk linked it
  // and did not evaluate it: the walk loaded a dependency for a linking
  // importer, the graph has top-level await, or a sibling threw first. It is
  // fully instantiated, so evaluating it now is all that is left.
  private evaluateLinkedModule(
    module: VMModuleWithAsyncGraph,
    mode: SyncEsmMode,
  ): ESModule | LoadAsync {
    if (moduleHasAsyncGraph(module)) {
      if (mode === 'sync-required') {
        throw makeRequireAsyncError(module.identifier, 'top-level await');
      }
      return LOAD_ASYNC;
    }

    // Deliberately not recorded in `evaluatingMap`, unlike the legacy path.
    // The async-graph check above means this only ever evaluates a graph that
    // finishes before `evaluate()` returns, so there is no pending promise for
    // another caller to await - and the legacy path only populates that map in
    // its own async branch. Neither path awaits between reading `status` and
    // calling `evaluate()`, so a duplicate evaluation cannot start in between.
    module.evaluate().catch(noop);

    if (module.status === 'errored') {
      throw module.error;
    }
    invariant(
      module.status === 'evaluated',
      `Expected synchronous evaluation to complete for ${module.identifier}, but module status is "${module.status}". This is a bug in Jest, please report it!`,
    );
    return module;
  }

  // Legacy-path counterpart of the walker's per-request check: scan a freshly
  // constructed module's requests where Node exposes them.
  private throwOnSourcePhaseRequests(
    module: VMModuleWithAsyncGraph,
    identifier: string,
  ): void {
    if (module.moduleRequests === undefined) return;
    for (const {specifier, phase} of module.moduleRequests) {
      if (phase === 'source') {
        throw makeSourcePhaseUnsupportedError(specifier, identifier);
      }
    }
  }

  private getContext(): VMContext {
    invariant(
      typeof this.environment.getVmContext === 'function',
      'ES Modules are only supported if your test environment has the `getVmContext` function',
    );
    const context = this.environment.getVmContext();
    invariant(context, 'Test environment has been torn down');
    return context;
  }

  // Adopts a live entry under `cacheKey` into the local scratch. `'bail'`
  // means the registry holds something the caller can't use synchronously: a
  // mid-flight Promise from the legacy async path, or a module still being
  // linked (legacy can stash an `'unlinked'` SourceTextModule here while
  // link/evaluate runs).
  private adoptRegistryEntry(
    cacheKey: string,
    registry: ModuleRegistry | Map<string, JestModule>,
    scratch: Map<string, ScratchEntry>,
  ): 'adopted' | 'bail' | 'absent' {
    if (scratch.has(cacheKey)) return 'adopted';
    const fromRegistry = registry.get(cacheKey);
    if (fromRegistry === undefined) return 'absent';
    if (fromRegistry instanceof Promise) return 'bail';
    const cached = fromRegistry as VMModuleWithAsyncGraph;
    if (cached.status === 'errored') throw cached.error;
    if (cached.status !== 'evaluated' && cached.status !== 'linked') {
      return 'bail';
    }
    scratch.set(cacheKey, {cacheKey, kind: 'prelinked', module: cached});
    return 'adopted';
  }

  // Commits (or reuses) a synthetic-module entry under `cacheKey` in both the
  // local scratch and the long-lived registry.
  private tryCommitSynthetic(
    cacheKey: string,
    registry: ModuleRegistry | Map<string, JestModule>,
    scratch: Map<string, ScratchEntry>,
    build: () => VMModuleWithAsyncGraph,
  ): boolean {
    const adoption = this.adoptRegistryEntry(cacheKey, registry, scratch);
    if (adoption === 'bail') return false;
    if (adoption === 'adopted') return true;
    const module = build();
    registry.set(cacheKey, module);
    scratch.set(cacheKey, {cacheKey, kind: 'prelinked', module});
    return true;
  }

  // Node answers `import.meta.resolve('fs')` with `'node:fs'`, not a file URL -
  // a builtin has no path to turn into one.
  //
  // Deliberate divergence: Node's `import.meta.resolve` is resolution-only -
  // `resolve('./missing.js')` returns the URL without checking existence, and
  // an unresolvable bare specifier throws ERR_MODULE_NOT_FOUND. Here the full
  // jest-resolve pipeline answers (moduleNameMapper, extension resolution,
  // haste), which is the point of the API inside a test - so a missing file
  // throws ERR_MODULE_NOT_FOUND instead of returning a URL.
  private resolveForImportMeta(parentPath: string, specifier: string): string {
    // Node echoes `node:` specifiers verbatim - even with a query or fragment,
    // which only fail later, at load time.
    if (specifier.startsWith('node:')) {
      return specifier;
    }
    const {pathOrSpecifier, suffix} = splitQueryAndFragment(specifier);
    const resolved = this.resolveImport(parentPath, pathOrSpecifier);
    if (this.resolution.isCoreModule(resolved)) {
      if (suffix !== '') {
        throw makeUnknownBuiltinError(specifier);
      }
      return canonicalCoreSpecifier(resolved);
    }
    return fileCacheKey(resolved, suffix);
  }

  private resolveImport(from: string, specifier: string): string {
    try {
      return this.resolution.resolveEsm(from, specifier);
    } catch (error) {
      throw toImportResolutionError(error, specifier);
    }
  }

  private async resolveImportAsync(
    from: string,
    specifier: string,
  ): Promise<string> {
    try {
      return await this.resolution.resolveEsmAsync(from, specifier);
    } catch (error) {
      throw toImportResolutionError(error, specifier);
    }
  }

  // Deriving the module ID for a mock decision resolves the specifier, so an
  // unresolvable import can fail here before it reaches `resolveImport`.
  private shouldMockImport(from: string, specifier: string): MockDecision {
    try {
      return this.mockState.shouldMockEsmSync(from, specifier);
    } catch (error) {
      throw toImportResolutionError(error, specifier);
    }
  }

  private async shouldMockImportAsync(
    from: string,
    specifier: string,
  ): Promise<MockDecision> {
    try {
      return await this.mockState.shouldMockEsmAsync(from, specifier);
    } catch (error) {
      throw toImportResolutionError(error, specifier);
    }
  }

  private resolveSpecifierForSyncGraph(
    referencingIdentifier: string,
    specifier: string,
    context: VMContext,
    scratch: Map<string, ScratchEntry>,
    registry: ModuleRegistry | Map<string, JestModule>,
    mode: SyncEsmMode,
    pendingBuilds: PendingBuilds,
  ): ResolvedSyncSpecifier | LoadAsync {
    if (specifier === '@jest/globals') {
      const cacheKey = `@jest/globals/${referencingIdentifier}`;
      const ok = this.tryCommitSynthetic(cacheKey, registry, scratch, () =>
        this.jestGlobals.esmGlobalsModule(referencingIdentifier, context),
      );
      return ok ? {cacheKey, enqueue: null, modulePath: cacheKey} : LOAD_ASYNC;
    }

    const {pathOrSpecifier: specifierPath, suffix} =
      splitQueryAndFragment(specifier);

    // `data:` URIs pass through the split whole, so the mock decision sees
    // the full specifier - the same form the mock was registered under.
    const {shouldMock, moduleID} = this.shouldMockImport(
      referencingIdentifier,
      specifierPath,
    );
    if (shouldMock && this.mockDecisionServable(moduleID)) {
      // Import-attribute validation runs against the returned module path -
      // an extensionless or bare specifier of a JSON module must still
      // validate as JSON, so hand back the resolved target where one exists.
      const validationPath = this.resolveMockTargetForValidation(
        referencingIdentifier,
        specifierPath,
      );
      if (this.registries.getModuleMock(moduleID) !== undefined) {
        // Adopting an already-built instance runs no user code, so it can
        // happen mid-resolution.
        const mocked = this.importMockSync(
          referencingIdentifier,
          specifierPath,
          moduleID,
          context,
          scratch,
          mode,
        );
        if (mocked === LOAD_ASYNC) return LOAD_ASYNC;
        return {
          cacheKey: mocked.cacheKey,
          enqueue: null,
          modulePath: validationPath,
        };
      }
      // Anything that executes user code waits until the graph has fully
      // resolved, with the pending CJS builds: a factory's side effects, and
      // the real-module load generation performs for its metadata.
      pendingBuilds.mocks.push({
        from: referencingIdentifier,
        moduleID,
        specifierPath,
      });
      return {cacheKey: moduleID, enqueue: null, modulePath: validationPath};
    }

    if (specifierPath.startsWith('data:')) {
      const cacheKey = new URL(specifierPath).href;
      return {
        cacheKey,
        enqueue: {cacheKey, modulePath: cacheKey},
        modulePath: cacheKey,
      };
    }

    if (this.resolution.isCoreModule(specifierPath)) {
      if (suffix !== '') {
        throw makeUnknownBuiltinError(
          canonicalCoreSpecifier(specifierPath) + suffix,
        );
      }
      // `fs` and `node:fs` are one module to Node, so they have to share one
      // registry entry - otherwise each form gets its own synthetic wrapper and
      // `import * as a from 'fs'` !== `import * as b from 'node:fs'`.
      const cacheKey = canonicalCoreSpecifier(specifierPath);
      return {
        cacheKey,
        enqueue: {cacheKey, modulePath: cacheKey},
        modulePath: cacheKey,
      };
    }

    // The sync resolution is authoritative in both modes: sync-preferred
    // walks never start under a resolver with a distinct async hook, and
    // require() cannot await one. Bailing to the legacy path on failure
    // would execute already-resolved CJS deps before rediscovering the same
    // error, where Node runs nothing when the graph fails to resolve.
    const resolved = this.resolveImport(referencingIdentifier, specifierPath);

    const cacheKey = fileCacheKey(resolved, suffix);
    if (
      mode === 'sync-required' &&
      this.isDepBlockedByOuterWalk(cacheKey, registry)
    ) {
      throw makeRequireCycleError(resolved, referencingIdentifier);
    }
    if (
      !resolved.endsWith('.json') &&
      !isWasm(resolved) &&
      !this.shouldLoadAsEsm(resolved)
    ) {
      const adoption = this.adoptRegistryEntry(cacheKey, registry, scratch);
      if (adoption === 'bail') return LOAD_ASYNC;
      if (adoption === 'absent' && !pendingBuilds.queuedCjsKeys.has(cacheKey)) {
        pendingBuilds.queuedCjsKeys.add(cacheKey);
        pendingBuilds.cjs.push({
          cacheKey,
          modulePath: resolved,
          referencingIdentifier,
        });
      }
      return {cacheKey, enqueue: null, modulePath: resolved};
    }

    return {
      cacheKey,
      enqueue: {cacheKey, modulePath: resolved},
      modulePath: resolved,
    };
  }

  private importMockSync(
    from: string,
    moduleName: string,
    moduleID: string,
    context: VMContext,
    scratch: Map<string, ScratchEntry>,
    mode: SyncEsmMode,
    resolvedPath?: string,
  ): LoadAsync | {cacheKey: string} {
    const existing = this.registries.getModuleMock(moduleID);
    if (existing instanceof Promise) {
      if (mode === 'sync-required') {
        throw makeRequireAsyncError(moduleName, 'mock factory is async');
      }
      return LOAD_ASYNC;
    }
    if (existing) {
      if (existing.status === 'errored') throw existing.error;

      if (!scratch.has(moduleID)) {
        scratch.set(moduleID, {
          cacheKey: moduleID,
          excludeFromRegistry: true,
          kind: 'prelinked',
          module: existing,
        });
      }
      return {cacheKey: moduleID};
    }

    const factory = this.mockState.getEsmFactory(moduleID);
    // No registered factory means the decision came from automocking (or a
    // manual `__mocks__` file found for an unresolvable name) - the ESM
    // counterpart of `Runtime._requireMockWithId`'s factory-less branches.
    if (factory === undefined) {
      return this.importGeneratedMockSync(
        from,
        moduleName,
        moduleID,
        context,
        scratch,
        mode,
        resolvedPath,
      );
    }

    const result = factory();
    if (isPromise(result)) {
      // The factory has already run - discarding the promise would invoke it
      // a second time on the legacy retry and turn a rejection into an
      // unhandled rejection that kills the worker. Register the in-flight
      // module instead so the retry (or a later import) adopts it.
      const pending = Promise.resolve(result).then(exports =>
        evaluateSyntheticModule(
          syntheticFromExports(
            moduleName,
            context,
            exports as Record<string, unknown>,
          ),
        ),
      );
      pending.catch(noop);
      this.registries.setModuleMock(moduleID, pending);
      if (mode === 'sync-required') {
        throw makeRequireAsyncError(moduleName, 'mock factory is async');
      }
      return LOAD_ASYNC;
    }

    const synth = syntheticFromExports(
      moduleName,
      context,
      result as Record<string, unknown>,
    );
    this.registries.setModuleMock(moduleID, synth);
    scratch.set(moduleID, {
      cacheKey: moduleID,
      excludeFromRegistry: true,
      kind: 'prelinked',
      module: synth,
    });
    return {cacheKey: moduleID};
  }

  // A mock decision is servable mid-generation only when an instance or a
  // registered factory already exists. A factory-less decision would recurse
  // into generation, and a synchronously evaluable cycle (a.mjs <-> b.mjs)
  // then links the in-progress module against its empty metadata placeholder
  // and fails with "does not provide an export". Loading the real module
  // instead keeps the metadata faithful; the dep's own mock generates at its
  // own import edges.
  // Mock decisions can rest on names that never resolve (root manual mocks,
  // virtual modules), so a failed resolution keeps the raw specifier.
  private resolveMockTargetForValidation(
    from: string,
    specifierPath: string,
  ): string {
    if (specifierPath.startsWith('data:')) return specifierPath;
    try {
      return this.resolution.resolveEsm(from, specifierPath);
    } catch {
      return specifierPath;
    }
  }

  // `jest.unmock`/`jest.deepUnmock` record their decision in the CJS map,
  // and this require() entry consults the independent ESM map afterwards -
  // without this check an automock decision would override unmock's
  // documented guarantee that require() returns the real module. Registered
  // `unstable_mockModule` factories still serve: unmocking those is
  // `unstable_unmockModule`'s job.
  // Consults the ID the CJS decision derived - jest.unmock records it from
  // the requested name, and for a root-mocked bare package the name-derived
  // ID embeds the mock path while a path-derived one does not.
  private cjsUnmockBlocksGeneratedMock(
    from: string,
    moduleName: string,
    modulePath: string,
    moduleID: string,
  ): boolean {
    if (this.mockState.getEsmFactory(moduleID) !== undefined) return false;
    const cjsModuleId = this.mockState.getCjsModuleId(from, moduleName);
    if (!this.mockState.isExplicitlyUnmocked(cjsModuleId)) return false;
    // jest.deepUnmock records its transitive scope under the CJS ID; the
    // real graph about to be walked consults the ESM ID of this root as the
    // importer, so mirror the mark - otherwise the root loads real while its
    // ESM deps stay automocked.
    if (this.mockState.isTransitivelyUnmocked(cjsModuleId)) {
      this.mockState.markTransitive(
        this.mockState.getEsmModuleId(from, modulePath),
        false,
      );
    }
    return true;
  }

  private mockDecisionServable(moduleID: string): boolean {
    return (
      this.generatingMockDepth === 0 ||
      this.registries.getModuleMock(moduleID) !== undefined ||
      this.mockState.getEsmFactory(moduleID) !== undefined
    );
  }

  private importGeneratedMockSync(
    from: string,
    moduleName: string,
    moduleID: string,
    context: VMContext,
    scratch: Map<string, ScratchEntry>,
    mode: SyncEsmMode,
    resolvedPath?: string,
  ): LoadAsync | {cacheKey: string} {
    // A data: URI is its own module - there is no file to have a sibling or
    // root manual mock.
    const manualMockPath = moduleName.startsWith('data:')
      ? null
      : this.resolution.findEsmManualMock(from, moduleName, resolvedPath);
    // The load runs against scratch registries so the module executed here
    // (the mock file, or the real module inspected for automock metadata)
    // doesn't pollute the live caches - mirroring `withScratchRegistries` in
    // the CJS automock path.
    const mockModule = manualMockPath
      ? this.registries.withScratchRegistries(() =>
          this.loadModuleForMockSync(from, manualMockPath, context, mode),
        )
      : this.buildAutomockSync(from, moduleName, context, mode, resolvedPath);
    if (mockModule === LOAD_ASYNC) return LOAD_ASYNC;
    this.registries.setModuleMock(moduleID, mockModule);
    scratch.set(moduleID, {
      cacheKey: moduleID,
      excludeFromRegistry: true,
      kind: 'prelinked',
      module: mockModule,
    });
    return {cacheKey: moduleID};
  }

  // Loads a module by path with mocks out of the picture: either the manual
  // mock file itself, or the real module automocking needs metadata from.
  // CJS files can't go through the graph walker (their transform output
  // expects the CJS wrapper), so they load through the mock-free
  // `Runtime.requireModule` seam and get the usual synthetic wrapper.
  private loadModuleForMockSync(
    from: string,
    modulePath: string,
    context: VMContext,
    mode: SyncEsmMode,
  ): ESModule | LoadAsync {
    if (modulePath.startsWith('data:')) {
      return this.tryLoadGraphSync(modulePath, '', mode);
    }
    if (
      !modulePath.endsWith('.json') &&
      !isWasm(modulePath) &&
      !this.shouldLoadAsEsm(modulePath) &&
      !this.isUnmarkedEsm(modulePath)
    ) {
      try {
        this.resolution.markResolvedForCjs(from, modulePath);
        const synthetic = buildCjsAsEsmSyntheticModule(
          from,
          modulePath,
          context,
          this.requireModule,
          this.cjsExportsCache,
        );
        return evaluateSyntheticModule(synthetic);
      } catch (error) {
        if (!(error instanceof CjsParseError)) throw error;
        if (this.resolution.isExplicitlyCommonjs(modulePath)) throw error.cause;
        // ESM syntax without an ESM marker - load through the walker below.
      }
    }
    return this.tryLoadGraphSync(modulePath, '', mode);
  }

  private buildAutomockSync(
    from: string,
    moduleName: string,
    context: VMContext,
    mode: SyncEsmMode,
    resolvedPath?: string,
  ): SyntheticModule | LoadAsync {
    const moduleMocker = this.environment.moduleMocker;
    invariant(
      moduleMocker,
      '`moduleMocker` must be set on an environment when created',
    );
    const modulePath =
      resolvedPath ??
      (moduleName.startsWith('data:')
        ? moduleName
        : this.resolution.resolveEsm(from, moduleName));
    // The CJS automock caches metadata for the raw module.exports under the
    // bare path; the namespace shape (default/'module.exports' and per-name
    // bindings) differs, so the two must not share an entry.
    const metadataKey = `esm:${modulePath}`;
    if (!this.mockState.hasMockMetadata(metadataKey)) {
      // Seeded before the load so a mock cycle resolves against the
      // placeholder instead of recursing - same trick as `generateMock`.
      this.mockState.setMockMetadata(
        metadataKey,
        moduleMocker.getMetadata({}) ?? {},
      );
      let realModule: ESModule | LoadAsync;
      this.generatingMockDepth++;
      try {
        realModule = this.registries.withScratchRegistries(() =>
          this.loadModuleForMockSync(from, modulePath, context, mode),
        );
      } catch (error) {
        this.mockState.deleteMockMetadata(metadataKey);
        throw error;
      } finally {
        this.generatingMockDepth--;
      }
      if (realModule === LOAD_ASYNC) {
        // The placeholder must not survive a bail: the legacy retry would
        // read it back as finished metadata and produce an empty mock.
        this.mockState.deleteMockMetadata(metadataKey);
        return LOAD_ASYNC;
      }
      const metadata = moduleMocker.getMetadata(realModule.namespace);
      if (metadata == null) {
        this.mockState.deleteMockMetadata(metadataKey);
        throw new Error(
          `Failed to get mock metadata: ${modulePath}\n\n` +
            'See: https://jestjs.io/docs/manual-mocks#content',
        );
      }
      this.mockState.setMockMetadata(metadataKey, metadata);
    }
    const generated = moduleMocker.generateFromMetadata(
      this.mockState.getMockMetadata(metadataKey)!,
    );
    const mockRecord = this.mockState.notifyMockGenerated(
      modulePath,
      generated,
    );
    // The resolved path is the identifier: the legacy dynamic-import path
    // validates import attributes against it, so a JSON target reached
    // through an extensionless specifier must read as a .json module.
    return syntheticFromExports(
      modulePath,
      context,
      mockRecord as Record<string, unknown>,
    );
  }

  // Uses `new WebAssembly.Module(bytes)` (sync, blocks on large modules).
  private buildSyncWasmEntry({
    bytes,
    cacheKey,
    context,
    identifier,
    mode,
    pendingBuilds,
    registry,
    scratch,
    worklist,
  }: {
    bytes: BufferSource;
    cacheKey: string;
    context: VMContext;
    identifier: string;
    mode: SyncEsmMode;
    pendingBuilds: PendingBuilds;
    registry: ModuleRegistry | Map<string, JestModule>;
    scratch: Map<string, ScratchEntry>;
    worklist: Array<WorklistEntry>;
  }): ScratchEntry | LoadAsync {
    const wasmModule = new WebAssembly.Module(bytes);
    return this.buildSyncSourceEntry({
      cacheKey,
      code: buildWasmModuleSource(wasmModule),
      context,
      identifier,
      initializeImportMeta: meta => initializeWasmImportMeta(meta, wasmModule),
      mode,
      pendingBuilds,
      registry,
      scratch,
      worklist,
    });
  }

  // `import.meta.resolve` inside a data: module. A data: base URL is not
  // hierarchical, so Node resolves only built-in modules and specifiers that
  // are themselves absolute URLs - relative and bare specifiers both throw.
  private dataUriMetaResolve(specifier: string): (request: string) => string {
    return request => {
      if (this.resolution.isCoreModule(request)) {
        return canonicalCoreSpecifier(request);
      }
      if (urlSchemeRegex.test(request)) {
        return new URL(request).href;
      }
      const error: NodeJS.ErrnoException = new TypeError(
        `Failed to resolve module specifier "${request}" from "${specifier}": Invalid relative URL or base scheme is not hierarchical.`,
      );
      error.code = 'ERR_UNSUPPORTED_RESOLVE_REQUEST';
      throw error;
    };
  }

  private buildSyncDataUriEntry({
    cacheKey,
    context,
    mode,
    pendingBuilds,
    registry,
    scratch,
    specifier,
    worklist,
  }: {
    cacheKey: string;
    context: VMContext;
    mode: SyncEsmMode;
    pendingBuilds: PendingBuilds;
    registry: ModuleRegistry | Map<string, JestModule>;
    scratch: Map<string, ScratchEntry>;
    specifier: string;
    worklist: Array<WorklistEntry>;
  }): ScratchEntry | LoadAsync {
    const {mime, code} = parseDataUri(specifier);

    if (mime === 'application/wasm') {
      return this.buildSyncWasmEntry({
        bytes: new Uint8Array(code as Buffer),
        cacheKey,
        context,
        identifier: specifier,
        mode,
        pendingBuilds,
        registry,
        scratch,
        worklist,
      });
    }

    if (mime === 'application/json') {
      return {
        cacheKey,
        kind: 'prelinked',
        module: this.buildJsonModule(code as string, specifier, context),
      };
    }

    return this.buildSyncSourceEntry({
      cacheKey,
      code: code as string,
      context,
      identifier: specifier,
      initializeImportMeta: meta => {
        meta.url = specifier;
        meta.main = false;
        meta.resolve = this.dataUriMetaResolve(specifier);
        (meta as JestImportMeta).jest =
          this.jestGlobals.jestObjectFor(specifier);
      },
      mode,
      pendingBuilds,
      registry,
      scratch,
      worklist,
    });
  }

  // The source-module half of a sync walk: construct, refuse top-level await
  // under require(), then resolve each static import so the caller can link
  // the graph. Callers differ only in what `import.meta` gets.
  private buildSyncSourceEntry({
    cacheKey,
    code,
    context,
    identifier,
    initializeImportMeta,
    mode,
    pendingBuilds,
    registry,
    scratch,
    worklist,
  }: {
    cacheKey: string;
    code: string;
    context: VMContext;
    identifier: string;
    initializeImportMeta: (meta: ImportMeta) => void;
    mode: SyncEsmMode;
    pendingBuilds: PendingBuilds;
    registry: ModuleRegistry | Map<string, JestModule>;
    scratch: Map<string, ScratchEntry>;
    worklist: Array<WorklistEntry>;
  }): ScratchEntry | LoadAsync {
    const module = new SourceTextModule(code, {
      context,
      identifier,
      importModuleDynamically: this.dynamicImport,
      initializeImportMeta,
    }) as VMModuleWithAsyncGraph;

    if (
      mode === 'sync-required' &&
      typeof module.hasTopLevelAwait === 'function' &&
      module.hasTopLevelAwait()
    ) {
      throw makeRequireAsyncError(identifier, 'top-level await');
    }

    // If we got here without `moduleRequests`, the capability gate is lying.
    invariant(
      module.moduleRequests !== undefined,
      `moduleRequests unavailable on ${identifier}`,
    );
    const deps: Array<string> = [];
    for (const {specifier, attributes, phase} of module.moduleRequests) {
      if (phase === 'source') {
        throw makeSourcePhaseUnsupportedError(specifier, identifier);
      }
      const resolved = this.resolveSpecifierForSyncGraph(
        identifier,
        specifier,
        context,
        scratch,
        registry,
        mode,
        pendingBuilds,
      );
      if (resolved === LOAD_ASYNC) return LOAD_ASYNC;
      this.importAttributeValidator.validate(
        resolved.modulePath,
        attributes,
        identifier,
      );
      deps.push(resolved.cacheKey);
      if (resolved.enqueue) worklist.push(resolved.enqueue);
    }

    return {cacheKey, deps, kind: 'source', module};
  }

  private buildJsonModule(
    jsonText: string,
    identifier: string,
    context: VMContext,
  ): SyntheticModule {
    return buildJsonSyntheticModule(jsonText, identifier, context, text =>
      this.environment.global.JSON.parse(text),
    );
  }

  // Synthetic-module wrappers that close over the primitive deps. The
  // `requireModuleOrMock` callback inside `buildCjsAsEsmSyntheticModule`
  // is the extension-point bridge to `Runtime.requireModuleOrMock`.
  private buildCjsAsEsmSyntheticModule(
    from: string,
    modulePath: string,
    context: VMContext,
  ): SyntheticModule {
    this.resolution.markResolvedForCjs(from, modulePath);
    return buildCjsAsEsmSyntheticModule(
      from,
      modulePath,
      context,
      this.requireModuleOrMock,
      this.cjsExportsCache,
    );
  }

  // TODO: legacy async path - everything below is deletable when min-Node
  // ≥ v24.9 (the sync core handles all entry shapes). Drop the `linkingMap`
  // / `evaluatingMap` fields with it.

  // Called from CJS bodies via `compileFunction`'s `importModuleDynamically`.
  dynamicImportFromCjs(
    specifier: string,
    identifier: string,
    context: VMContext,
    importAttributes?: ImportAttributes,
    phase?: string,
  ): Promise<VMModule> {
    if (phase === 'source') {
      return Promise.reject(
        makeSourcePhaseUnsupportedError(specifier, identifier),
      );
    }
    return this.resolveModule<VMModule>(specifier, identifier, context).then(
      m => {
        this.importAttributeValidator.validate(
          m.identifier,
          importAttributes ?? {},
          identifier,
        );
        return this.linkAndEvaluateModule(m);
      },
    );
  }

  // Public entry for `Runtime.unstable_importModule`. Runtime keeps the
  // public method as the override seam; this is the body.
  async loadAndEvaluate(from: string, moduleName?: string): Promise<unknown> {
    invariant(
      runtimeSupportsVmModules,
      'You need to run with a version of node that supports ES Modules in the VM API. See https://jestjs.io/docs/ecmascript-modules',
    );
    const {pathOrSpecifier, suffix} = splitQueryAndFragment(moduleName ?? '');
    const modulePath = await this.resolveImportAsync(from, pathOrSpecifier);
    const module = await this.loadEsmModule(modulePath, suffix);
    return this.linkAndEvaluateModule(module);
  }

  private async loadEsmModule(
    modulePath: string,
    suffix = '',
    target: GraphTarget = 'evaluated',
  ): Promise<ESModule> {
    // Three gates here. `supportsSyncEvaluate` is a Node-version check: the
    // sync core relies on `SyntheticModule` starting `'linked'` and on
    // `evaluate()` completing sync, both of which need v22.21+ / v24.8+.
    // `canResolveSync` is a configured-resolver check: with an async-only
    // user resolver `findNodeModule` silently falls back to the default
    // resolver and would silently miss user mappings. A resolver with a
    // distinct `async` hook next to its sync one never takes the sync walk
    // for imports at all - even a successful sync resolution may disagree
    // with the async hook `resolveModuleAsync` would pick.
    if (
      supportsSyncEvaluate &&
      this.resolution.canResolveSync() &&
      !this.resolution.hasDistinctAsyncResolver()
    ) {
      const loaded = this.loadGraphSync(
        modulePath,
        suffix,
        'sync-preferred',
        target,
      );
      if (loaded !== LOAD_ASYNC) return loaded;
    }
    if (!this.resolution.isCoreModule(modulePath)) {
      this.importTimer?.markIncomplete();
    }

    const {cacheKey} = this.canonicalizeRoot(modulePath, suffix);
    const registry = this.registries.getActiveEsmRegistry();

    if (this.transformCache.hasMutex(cacheKey)) {
      await this.transformCache.awaitMutex(cacheKey);
    }

    if (!registry.has(cacheKey)) {
      const context = this.getContext();

      const {
        promise: mutex,
        resolve: transformResolve,
        reject: transformReject,
      } = Promise.withResolvers<void>();
      // Prevent an unhandled-rejection warning when no concurrent caller is
      // awaiting the mutex — the originating caller re-throws the error itself.
      // Concurrent waiters still see the rejection because they await `mutex`.
      mutex.catch(noop);
      this.transformCache.setMutex(cacheKey, mutex);

      try {
        if (isWasm(modulePath)) {
          const wasm = this.importWasmModule(
            this.fileCache.readFileBuffer(modulePath),
            modulePath,
            context,
          );
          registry.set(cacheKey, wasm);
          transformResolve();
          return wasm;
        }

        if (this.resolution.isCoreModule(modulePath)) {
          const core = evaluateSyntheticModule(
            buildCoreSyntheticModule(modulePath, context, name =>
              this.coreModule.require(name),
            ),
          );
          registry.set(cacheKey, core);
          transformResolve();
          return core;
        }

        let module: VMModule;
        if (modulePath.endsWith('.json')) {
          // An async-only transformer matched to JSON cannot go through the
          // sync `transformJson` - await the full transform like the pre-BOM
          // code did and strip the BOM off its output instead.
          const jsonSource = this.transformCache.canTransformSync(modulePath)
            ? this.transformCache.transformJson(
                modulePath,
                ESM_TRANSFORM_OPTIONS,
              )
            : stripBOM(
                await this.transformCache.transformAsync(
                  modulePath,
                  ESM_TRANSFORM_OPTIONS,
                ),
              );
          module = this.buildJsonModule(jsonSource, modulePath, context);
        } else {
          const transformedCode = this.transformCache.canTransformSync(
            modulePath,
          )
            ? this.transformCache.transform(modulePath, ESM_TRANSFORM_OPTIONS)
            : await this.transformCache.transformAsync(
                modulePath,
                ESM_TRANSFORM_OPTIONS,
              );
          module = new SourceTextModule(transformedCode, {
            context,
            identifier: modulePath,
            importModuleDynamically: this.dynamicImport,
            initializeImportMeta: meta => {
              const metaUrl = cacheKey;
              meta.url = metaUrl;
              meta.filename = modulePath;
              meta.dirname = path.dirname(modulePath);
              meta.resolve = (specifier, parent: string | URL = metaUrl) => {
                const parentPath = fileURLToPath(parent);
                return this.resolveForImportMeta(parentPath, specifier);
              };
              meta.main = modulePath === this.testPath;
              (meta as JestImportMeta).jest =
                this.jestGlobals.jestObjectFor(modulePath);
            },
          });
        }

        this.throwOnSourcePhaseRequests(
          module as VMModuleWithAsyncGraph,
          modulePath,
        );

        invariant(
          !registry.has(cacheKey),
          `Module cache already has entry ${cacheKey}. This is a bug in Jest, please report it!`,
        );
        registry.set(cacheKey, module);
        transformResolve();
      } catch (error) {
        transformReject(error);
        throw error;
      } finally {
        this.transformCache.clearMutex(cacheKey);
      }
    }

    const module = registry.get(cacheKey);
    invariant(
      module,
      'Module cache does not contain module. This is a bug in Jest, please open up an issue',
    );
    return module as ESModule;
  }

  // The linker passes the target `'linked'`: a dependency's body must not run
  // while its importer is still linking.
  private async resolveModule<T = unknown>(
    specifier: string,
    referencingIdentifier: string,
    context: VMContext,
    target: GraphTarget = 'evaluated',
  ): Promise<T> {
    if (
      this.testState.bailIfTornDown(
        'You are trying to `import` a file after the Jest environment has been torn down.',
      )
    ) {
      // @ts-expect-error -- exiting
      return;
    }

    const registry = this.registries.getActiveEsmRegistry();

    if (specifier === '@jest/globals') {
      const globalsIdentifier = `@jest/globals/${referencingIdentifier}`;
      const fromCache = registry.get(globalsIdentifier);
      if (fromCache) {
        return fromCache as T;
      }
      const globals = evaluateSyntheticModule(
        this.jestGlobals.esmGlobalsModule(referencingIdentifier, context),
      );
      registry.set(globalsIdentifier, globals);
      return globals as T;
    }

    if (specifier.startsWith('data:')) {
      const dataDecision = await this.mockState.shouldMockEsmAsync(
        referencingIdentifier,
        specifier,
      );
      if (dataDecision.shouldMock) {
        return this.importMock(
          referencingIdentifier,
          specifier,
          dataDecision.moduleID,
          context,
        );
      }
      // The canonical serialization (whitespace stripped, non-ASCII
      // percent-encoded) is the module's URL: spelling variants of one URL
      // share an instance, exactly as in Node.
      specifier = new URL(specifier).href;
      const fromCache = registry.get(specifier);
      if (fromCache) {
        return fromCache as T;
      }
      const {mime, code} = parseDataUri(specifier);
      let module: VMModule;
      if (mime === 'application/wasm') {
        module = await this.importWasmModule(
          new Uint8Array(code as Buffer),
          specifier,
          context,
        );
      } else if (mime === 'application/json') {
        module = this.buildJsonModule(code as string, specifier, context);
      } else {
        module = new SourceTextModule(code as string, {
          context,
          identifier: specifier,
          importModuleDynamically: this.dynamicImport,
          initializeImportMeta: meta => {
            meta.url = specifier;
            meta.main = false;
            meta.resolve = this.dataUriMetaResolve(specifier);
            (meta as JestImportMeta).jest =
              this.jestGlobals.jestObjectFor(specifier);
          },
        });
      }
      this.throwOnSourcePhaseRequests(
        module as VMModuleWithAsyncGraph,
        specifier,
      );
      registry.set(specifier, module);
      return module as T;
    }

    const {pathOrSpecifier: specifierPath, suffix} =
      splitQueryAndFragment(specifier);

    const decision = await this.shouldMockImportAsync(
      referencingIdentifier,
      specifierPath,
    );
    if (decision.shouldMock) {
      return this.importMock(
        referencingIdentifier,
        specifierPath,
        decision.moduleID,
        context,
      );
    }

    const resolved = await this.resolveImportAsync(
      referencingIdentifier,
      specifierPath,
    );

    if (
      resolved.endsWith('.json') ||
      this.resolution.isCoreModule(resolved) ||
      this.shouldLoadAsEsm(resolved)
    ) {
      return this.loadEsmModule(resolved, suffix, target) as T;
    }

    return this.loadCjsAsEsm(
      referencingIdentifier,
      resolved,
      suffix,
      context,
      target,
    ) as T;
  }

  private async linkAndEvaluateModule(module: VMModule): Promise<VMModule> {
    if (
      this.testState.bailIfTornDown(
        'You are trying to `import` a file after the Jest environment has been torn down.',
      )
    ) {
      // @ts-expect-error: exiting early
      return;
    }

    // Already-errored module from a prior failed evaluation.
    if (module.status === 'errored') {
      throw module.error;
    }

    if (module.status === 'unlinked') {
      this.linkingMap.set(
        module,
        module.link(async (specifier, referencingModule, extra) => {
          const resolved = await this.resolveModule<VMModule>(
            specifier,
            referencingModule.identifier,
            referencingModule.context,
            'linked',
          );
          this.importAttributeValidator.validate(
            resolved.identifier,
            extra.attributes,
            referencingModule.identifier,
          );
          const dependencies =
            this.staticDependencies.get(referencingModule) ?? [];
          dependencies.push(resolved);
          this.staticDependencies.set(referencingModule, dependencies);
          return resolved;
        }),
      );
    }

    const linkPromise = this.linkingMap.get(module);
    if (linkPromise != null) {
      await linkPromise;
    } else if (module.status === 'linking') {
      // Module entered 'linking' via Node's cascade (a parent's link()
      // recursed into this dep without going through our code). We have no
      // promise to await, so yield via setImmediate - which lets all pending
      // microtasks (including Node's internal linker chain) drain - until
      // linking finishes.
      const deadline = Date.now() + 5000;
      while (module.status === 'linking') {
        if (Date.now() > deadline) {
          throw new Error(
            `Jest: module ${module.identifier} is stuck in 'linking' state after 5 s - ` +
              'this is likely a bug in Jest (please report it).',
          );
        }
        await new Promise<void>(resolve => setImmediate(resolve));
      }
    }

    if (module.status === 'linked') {
      if (supportsSyncEvaluate && !moduleHasAsyncGraph(module)) {
        // `evaluate()` fulfills synchronously when the graph has no top-level
        // await, so we don't need to yield. Errors land on `module.status`,
        // not as a Promise rejection. Gated on `supportsSyncEvaluate` because
        // pre-v22.21 / pre-v24.8 Node returns a genuinely-async Promise here
        // and the status invariant below would fire on `'evaluating'`.
        void module.evaluate().catch(noop);
        const status = module.status as VMModule['status'];
        if (status === 'errored') {
          throw module.error;
        }
        invariant(
          status === 'evaluated',
          `Expected synchronous evaluation to complete for ${module.identifier}, but module status is "${status}". This is a bug in Jest, please report it!`,
        );
      } else {
        // Async path: TLA somewhere in the graph, or Node lacks the v22.21+ /
        // v24.8+ sync-evaluate semantics. Store the promise so concurrent
        // callers finding the module in `'evaluating'` await the same one.
        this.evaluatingMap.set(module, module.evaluate());
      }
    }

    if (
      supportsSyncEvaluate &&
      module.status === 'evaluated' &&
      !this.evaluatingMap.has(module) &&
      moduleHasAsyncGraph(module)
    ) {
      this.evaluatingMap.set(module, this.evaluationStartedByImporter(module));
    }

    await this.evaluatingMap.get(module);

    // A concurrent caller may have driven the evaluation while we awaited the
    // link or evaluate promise, and it throws on its own stack - so re-read
    // the status rather than assuming we are the one that evaluated.
    if ((module.status as VMModule['status']) === 'errored') {
      throw module.error;
    }

    return module;
  }

  // `evaluate()` waits for a top-level await that is still pending. V8 aborts the
  // process when the import cycle of the module has failed, so find that first.
  private evaluationStartedByImporter(module: VMModule): Promise<void> {
    const seen = new Set<VMModule>();
    const queue = [module];
    while (queue.length > 0) {
      const current = queue.pop()!;
      if (seen.has(current)) {
        continue;
      }
      seen.add(current);
      if (current.status === 'errored') {
        return Promise.reject(current.error);
      }
      queue.push(...(this.staticDependencies.get(current) ?? []));
    }
    return module.evaluate();
  }

  private loadCjsAsEsm(
    from: string,
    modulePath: string,
    suffix: string,
    context: VMContext,
    target: GraphTarget,
  ): SyntheticModule | Promise<VMModule> {
    const registry = this.registries.getActiveEsmRegistry();
    const cacheKey = fileCacheKey(modulePath, suffix);
    const cached = registry.get(cacheKey);
    if (cached) {
      if (!(cached instanceof Promise) && cached.status === 'errored') {
        throw cached.error;
      }
      return cached as SyntheticModule | Promise<VMModule>;
    }

    if (this.isUnmarkedEsm(modulePath)) {
      return this.loadEsmModule(modulePath, suffix, target);
    }

    let synthetic: SyntheticModule;
    try {
      synthetic = this.buildCjsAsEsmSyntheticModule(from, modulePath, context);
    } catch (error) {
      if (!(error instanceof CjsParseError)) {
        this.commitCjsFailure({cacheKey, modulePath}, error, context, registry);
        throw error;
      }
      if (this.resolution.isExplicitlyCommonjs(modulePath)) throw error.cause;
      return this.loadEsmModule(modulePath, suffix, target);
    }

    const evaluated = evaluateSyntheticModule(synthetic);
    registry.set(cacheKey, evaluated);
    return evaluated;
  }

  private async importMock<T = unknown>(
    from: string,
    moduleName: string,
    moduleID: string,
    context: VMContext,
  ): Promise<T> {
    if (this.registries.hasModuleMock(moduleID)) {
      // A generated instance was built with the sync resolver hook - under a
      // distinct-hook resolver the import path excludes those, so fall
      // through to the factory error instead of reusing it. Factory
      // instances reuse regardless: no resolution shaped them.
      const generatedUnderSyncHook =
        this.mockState.getEsmFactory(moduleID) === undefined &&
        this.resolution.hasDistinctAsyncResolver();
      if (!generatedUnderSyncHook) {
        return this.registries.getModuleMock(moduleID) as T;
      }
    }

    const factory = this.mockState.getEsmFactory(moduleID);
    if (factory) {
      const invokedFactory = (await factory()) as Record<string, unknown>;
      const module = syntheticFromExports(moduleName, context, invokedFactory);
      this.registries.setModuleMock(moduleID, module);
      return evaluateSyntheticModule(module) as T;
    }

    // Factory-less decision (automock or manual mock). The generated-mock
    // builder is sync-core only; on capable Nodes reuse it here so dynamic
    // `import()` gets the same mocks as static imports and require(esm).
    // Generation is sync-only: it loads the real module's graph through the
    // sync walker, so every nested dependency resolves with the sync hook.
    // A resolver with a distinct async hook is therefore excluded - the
    // wrong graph would feed the metadata whenever the hooks disagree - and
    // keeps the factory error below. An async generation path does not
    // exist yet; the sync route is the default and covers the rest.
    if (
      supportsSyncEvaluate &&
      this.resolution.canResolveSync() &&
      !this.resolution.hasDistinctAsyncResolver()
    ) {
      let resolvedPath: string | undefined;
      try {
        resolvedPath = moduleName.startsWith('data:')
          ? moduleName
          : await this.resolution.resolveEsmAsync(from, moduleName);
      } catch (error) {
        // The decision can rest on a root manual __mocks__ entry for a name
        // that does not resolve - generation then loads that mock without a
        // target path.
        const manualMock = await this.resolution.getEsmMockModuleAsync(
          from,
          moduleName,
        );
        if (manualMock === null) throw error;
      }
      const scratch = new Map<string, ScratchEntry>();
      const generated = this.importGeneratedMockSync(
        from,
        moduleName,
        moduleID,
        context,
        scratch,
        'sync-preferred',
        resolvedPath,
      );
      if (generated !== LOAD_ASYNC) {
        // `linkAndEvaluateModule` evaluates the module for this caller.
        return scratch.get(generated.cacheKey)!.module as T;
      }
    }

    // Known hole: with an async-only resolver or transformer, a resolver
    // with distinct sync/async hooks, on Node without sync evaluation
    // (< 24.9), or when the real module's graph needs async evaluation
    // (top-level await), automock and manual __mocks__ decisions still end
    // here. Serving them needs an async twin of importGeneratedMockSync -
    // including generation isolation that survives awaits, which neither
    // the depth counter nor withScratchRegistries offers.
    throw new Error('Attempting to import a mock without a factory');
  }

  private async importWasmModule(
    source: BufferSource,
    identifier: string,
    context: VMContext,
  ): Promise<VMModule> {
    // Use async `WebAssembly.compile` (rather than the sync constructor used
    // by the v24.9+ sync core) to avoid blocking the event loop on large wasm
    // modules in the legacy async path.
    const wasmModule = await WebAssembly.compile(source);
    return new SourceTextModule(buildWasmModuleSource(wasmModule), {
      context,
      identifier,
      initializeImportMeta: meta => initializeWasmImportMeta(meta, wasmModule),
    });
  }

  // Shared async dynamic-import callback installed on every SourceTextModule
  // we construct. Goes through the legacy async path; revisit when min-Node
  // reaches v24.9 (Node may handle dynamic imports for us by then).
  private dynamicImport = async (
    specifier: string,
    referencingModule: VMModule,
    importAttributes?: ImportAttributes,
    phase?: string,
  ): Promise<VMModule> => {
    if (phase === 'source') {
      throw makeSourcePhaseUnsupportedError(
        specifier,
        referencingModule.identifier,
      );
    }
    invariant(
      runtimeSupportsVmModules,
      'You need to run with a version of node that supports ES Modules in the VM API. See https://jestjs.io/docs/ecmascript-modules',
    );
    this.testState.throwIfBetweenTests(
      'You are trying to `import` a file outside of the scope of the test code.',
    );
    this.testState.throwIfTornDown(
      'You are trying to `import` a file after the Jest environment has been torn down.',
    );
    const dyn = await this.resolveModule<VMModule>(
      specifier,
      referencingModule.identifier,
      referencingModule.context,
    );
    this.importAttributeValidator.validate(
      dyn.identifier,
      importAttributes ?? {},
      referencingModule.identifier,
    );
    return this.linkAndEvaluateModule(dyn);
  };
}
