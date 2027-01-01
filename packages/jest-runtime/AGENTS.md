# `jest-runtime` — agent notes

## What lives here

`jest-runtime` is the module loader that runs user test code: resolution, mocking, ESM/CJS interop, the `jest` object, `@jest/globals`. The public class is `Runtime` (`src/index.ts` — DI wiring + public API + test-state machine + static factories). Everything else lives under `src/internals/`:

**State holders & caches**

- `TestState` — `'loading' | 'inTest' | 'betweenTests' | 'tornDown'` machine + `isTornDown()` / `bailIfTornDown(msg)` / `throwIfTornDown(msg)` / `throwIfBetweenTests(msg)` helpers
- `MockState` — mock decisions, factories, virtual marks; also hosts `generateMock` (automock) at the bottom of the file
- `ModuleRegistries` — CJS/ESM/mock registries with an isolation overlay for `jest.isolateModules`
- `Resolution` — `jest-resolve` adapter with cjs/esm/manual-mock caches
- `TransformCache` / `FileCache` — code-transform and file-content caches
- `CjsExportsCache` — `cjs-module-lexer`-based static export analysis for CJS-as-ESM
- `V8CoverageCollector` — V8 coverage instrumentation
- `ChildProcessCoverage` — V8 coverage that Node writes for child processes and worker threads, through `NODE_V8_COVERAGE`

**Loaders & executors**

- `CjsLoader` — CJS require + manual-mock dispatch
- `EsmLoader` — ESM sync graph walker + legacy async path (one file; legacy block bracketed by a TODO header marking what deletes when min-Node ≥ v24.9)
- `ModuleExecutor` — `compileFunction` + module body invocation
- `RequireBuilder` / `CoreModuleProvider` — per-module `require` factory; core-module shimming
- `JestGlobals` — `@jest/globals` plumbing (`jest` object + test-runner globals)
- `TestMainModule` — shared cell for `require.main`

**Stateless helpers**

- `syntheticBuilders.ts`, `nodeCapabilities.ts`, `../helpers.ts`

## Hard rules

### Runtime is a public extension point

`Runtime` is documented as subclassable; downstream consumers override these methods:

- `requireModule`, `requireModuleOrMock`, `requireMock`, `requireActual`, `requireInternalModule`, `unstable_importModule`

Preserve their public signatures. **Any internal callback that "loads a module" must dispatch through these, never through a sibling internal directly.** E.g. wire `requireBuilder` with `requireDispatch: (from, name) => this.requireModuleOrMock(from, name)` — not `(from, name) => this.cjsLoader.requireModule(...)`. Subclass overrides flow through the public method, not around it.

### Capability gates stay glued to the body they guard

Three gates decide what the sync paths may do. `internals/nodeCapabilities.ts` exports the first two; the third is a `Resolution` method:

- `runtimeSupportsVmModules` — `typeof SyntheticModule === 'function'` (needs `--experimental-vm-modules`)
- `supportsSyncEvaluate` — Node 24.9+ (gates on `hasAsyncGraph`); required for the sync ESM graph walker
- `Resolution.canResolveSync()` — `false` when the user's configured resolver only exports an async hook

When moving a method that depends on a gate, carry the gate verbatim with the body it guards. Don't leave a comment in place of the runtime check; PR #16085 lost the `supportsSyncEvaluate` gate twice doing exactly that.

### VM module `status` invariants

Sync code paths must validate `vm.Module#status` before reuse:

- A `SourceTextModule` may live in a registry while still `'unlinked'` — the legacy async path stashes it before `link()` runs. Hand a cache entry straight back to a caller only at `'evaluated'`; reading `.namespace` in any earlier state is either a throw or a TDZ binding.
- Rethrow `module.error` when `status === 'errored'`.
- `'linked'` is adoptable — not returnable as-is, but not a bail either: a walk linked the module and did not evaluate it. That is the state of a dependency the legacy linker loaded (`loadGraphSync` with the target `'linked'`), of every module in a graph with top-level await until `linkAndEvaluateModule` evaluates the root, and of a module whose sibling threw first. It is instantiated, so evaluate it — `evaluateLinkedModule` at the root, or hand it to the root's evaluate cascade as an already-linked scratch entry.
- For `'unlinked' | 'linking' | 'evaluating'`, bail (sync-preferred) or surface a typed error (sync-required).
- `tryLoadGraphSync` must only return `LOAD_ASYNC` when something genuinely has to finish asynchronously — `requireEsmModule` turns that sentinel into the `ERR_REQUIRE_ESM` "concurrent import()" message, so returning it for any other reason reports a concurrent import that does not exist. Missing factory, missing `moduleRequests` API, errored cache, resolver errors → throw a typed error or `invariant`. A resolver with a distinct `async` hook (`Resolution.hasDistinctAsyncResolver()`) never enters a sync-preferred walk at all - even its successful sync resolutions may disagree with the async hook imports must honor.

### Mutex hygiene

`TransformCache.clear()` deliberately keeps `sourceMaps` while dropping transforms and mutexes. Whatever throws after teardown — a stray timer, a floating promise — has its stack formatted once the run has already reported (`requireAfterTeardown` shows the uncaught exception printing after the summary), so there is no point in the test lifecycle late enough to clear at. The registry holds path strings only, and the one strong reference to it is `@jest/source-map`'s active cache, which the next test file's `install` replaces.

`TransformCache.mutex` entries that aren't cleared after settle become permanent — every later sync-graph read of `hasMutex` returns `true` forever. Clear in `finally` after `transformResolve()` / `transformReject()`. Concurrent awaiters that grabbed the Promise reference before clear still see the rejection (the reference is independent of the Map entry).

## Tests

- Pick the appropriate test gate: `testWithVmEsm` for legacy-path tests and sync-graph tests that need `linkRequests` (needs `--experimental-vm-modules`); `testWithSyncEsm` for sync-graph tests that need `hasAsyncGraph` (Node 24.9+). All come from `@jest/test-utils` (gate details in the root `AGENTS.md`).
- `internals/__tests__/` test files mirror production files 1:1; extend with new `describe` blocks rather than splitting. Their APIs are NOT a stability contract — change them in lockstep with the implementation.

## Benchmark

Run it when you change module loading. It spawns the built CLI, so run `yarn build:js` first:

```bash
node packages/jest-runtime/__benchmarks__/test.mts 30 cjs # or esm
node packages/jest-runtime/__benchmarks__/test.mts 40 files # or mapped, rejected, vm-files
node packages/jest-runtime/__benchmarks__/test.mts 30 mixed
```

`cjs` and `esm` load a module tree that many times from one test file. `files` loads the CJS tree once from each of that many test files in one worker, so run it when you change what test files share, such as module lookups and transformed code.

- `mapped`: `moduleNameMapper` and the caches behind mock and module lookups. Some of them are in `jest-resolve`.
- `mixed`: a CommonJS file that many ES modules import. Node 24.9 or newer.
- `rejected`: a `require()` of an ES module that fails in every test file.
- `vm-files`: what Jest loads for itself in each test file with `--experimental-vm-modules`.

Without a mode, all of them run with the same number.

Read the `modules` column, not `total`. Use `yarn compare-benchmark` to compare two revisions. The benchmark uses `sampleJestWallTimes` from `benchmarks/sampleJestWallTimes.mts` because `bench-node` runs each function at least 13 extra times, and every run here starts a Jest process.
