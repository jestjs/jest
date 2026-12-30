# Jest Repository — Coding Agent Instructions

Large monorepo (55 packages, 200+ e2e fixtures) managed with Changesets and Yarn 4 (Berry, `node-modules` linker, not PnP). TypeScript everywhere, compiled with Webpack per package. Node engines `^22.22.2 || ^24.15.0 || >=26.0.0`.

## Setup

```bash
corepack enable
yarn install        # ~45 s. Python is required (node-gyp).
yarn build:js       # ~5 s. Required — e2e tests and cross-package imports load build/.
```

Unit tests MUST run the package under test from source: their `import {x} from '../'` resolves to the package's `src/`, transformed on the fly by `babel-jest`. E2E tests run against built output — their fixtures invoke `packages/jest-cli/bin/jest.js`, which loads every package from `build/`. Imports of _other_ workspace packages resolve through `main` to `build/` too, so `yarn build:js` is required after every checkout and after edits another package or an e2e fixture consumes. A "Module not found" error for one of the repo's own packages means that `build/` is missing or stale. Full `yarn build` (`build:js && build:ts && bundle:ts`) is 3–5 min and needed when working on type declarations or API Extractor output — and before `yarn typecheck:tests`, which resolves cross-package types from `build/*.d.ts` and reports phantom errors (e.g. missing custom matchers) in a fresh checkout without them.

Iterative: `yarn watch` (webpack), `yarn watch:ts` (declarations). Clean: `yarn build-clean`; full reset: `yarn clean-all`.

## Testing

**Set `FORCE_COLOR=1` on every test run, not only on snapshot updates.** Many unit snapshots contain ANSI escape sequences, and an agent shell has no TTY, so chalk turns colors off. If the variable is unset or `0`, those snapshots fail although the code is correct. Use `FORCE_COLOR=1` for e2e tests too: `e2e/runJest.ts` turns colors off for the Jest processes that it starts. To get readable output, strip the escape sequences from the output; do not set `FORCE_COLOR=0`. Update snapshots with `FORCE_COLOR=1 yarn jest <path> -u`: without the variable, `-u` writes the snapshots without their escape sequences.

```bash
export FORCE_COLOR=1              # repeat in each new shell or tool call

yarn jest <path>                  # specific file or directory
yarn jest-runtime-vm-modules      # jest-runtime and jsdom environments with --experimental-vm-modules
yarn workspace <name> test        # one package
yarn jest-coverage                # with coverage
yarn jest-jasmine-ci              # CI mode with jasmine2 runner
yarn test-leak                    # detectLeaks across jest-mock/jest-diff/pretty-format
yarn test-types                   # tstyche (type-level tests in __typetests__/)
yarn test-ts                      # TypeScript-config integration tests (separate config)
yarn test-ci-partial:parallel --max-workers <N> --shard=<M>/<N>   # CI-mode sharded
```

- Default runner is `jest-circus` (`JEST_JASMINE=1` swaps to `jest-jasmine2`, kept for compat). Default timeout 70 s.
- Configs: `jest.config.mjs` (main), `jest.config.ci.mjs` (CI reporters), `jest.config.ts.mjs` (the `test-ts` integration).
- New test files are `.ts` (some legacy `.js` remain).
- Each `__tests__/` directory under packages covered by `yarn typecheck:tests` has its own `tsconfig.json` extending `tsconfig.test.json`. Add `"node"` to its `types` array when using Node globals like `Console`/`Stats`/`__dirname`.
- **`yarn typecheck:tests` is gated in CI** — must exit 0. Adding a new package's tests means appending it to the glob in `package.json`.
- **Type tests for `expect` matchers belong in `packages/jest-types/__typetests__/expect/`**, not in `packages/expect/__typetests__/`. The `jest-types` suite tests the public `@jest/globals` surface (what users import); `packages/expect/__typetests__/` covers internal `expect`-package concerns only (e.g. `MatcherFunction`, `JestExpect` shape). When adding type tests for matcher signatures, add them to `jest-types`.
- **E2E tests (`e2e/__tests__/`) can't use `jest.mock`/`jest.fn`** — ESLint enforces this. Use fixture files instead.
- Some e2e tests need Mercurial: `brew install hg`.
- **Docblock pragmas** in test files: `@jest-environment <name>` overrides the test environment; `@jest-environment-options {"key": value}` merges into `testEnvironmentOptions`. Both are extracted by `jest-runner` and apply only to that file.

To run an e2e fixture manually:

```bash
cd e2e/<test-directory>
node ../../packages/jest-cli/bin/jest.js --no-cache
```

CI runs the test matrix with `nick-fields/retry` (10-min timeout, up to 3 retries on flake) across Ubuntu/macOS/Windows × Node 22/24/26/27. On PRs, macOS and Windows run only Node 26; the `full-ci` label adds Node 22/24/27 and jasmine2 there. The `jest-runtime` suite with `--experimental-vm-modules` follows the same split. If a test is consistently failing locally but green in CI, suspect a retry-masked flake.

`codecov/patch` and `codecov/project` report before the four `Node LTS on Ubuntu with coverage (N/4)` shards have uploaded, so their numbers mean nothing until those jobs finish; both are advisory anyway (`require_ci_to_pass: false`, `target: auto`). Coverage is measured only in the process running the suite, so a line reachable only through an e2e fixture always reads as uncovered.

### Test gotchas worth memorizing

- **Windows CI on path-shaped assertions**: when comparing against a value built via `path.join`/`path.dirname`/`path.basename`, build the expected value with `path.join` too. Hardcoded POSIX strings (`'/path/to/x'`) fail on Windows.
- **Throwing-getter regression on `globalThis` scans**: iterating `Object.keys(scope)` and reading `scope[key]` crashes if a user installed a throwing getter. Use `'key' in scope` (the `has` trap, not `get`) as the gate.
- **ESM helpers from `@jest/test-utils`**: `testWithVmEsm` (needs `--experimental-vm-modules`) and `testWithSyncEsm` (Node 24.9+, gates on `hasAsyncGraph`). `yarn jest packages/jest-runtime` does **not** include the ESM suite — use `yarn jest-runtime-vm-modules`. The unit tests of the jsdom environments run only there, on Node 24.9+.

## Benchmarks

Some packages have a benchmark in `packages/<name>/__benchmarks__/test.mts`. The comment at the top of each file has the exact command and its arguments. Most use `bench-node`, which needs `--allow-natives-syntax`:

```bash
yarn build:js                     # most benchmarks load build/
node --allow-natives-syntax packages/jest-resolve/__benchmarks__/test.mts
yarn typecheck:benchmarks         # after editing one; needs `yarn build:ts`
```

**When to run one**: before and after a change that is meant to improve performance, or that touches code a benchmark covers. Alternate between the two builds at least twice, with nothing else running, and put both sets of numbers in the PR description. Numbers from a busy machine only show that the benchmark works.

**When to add or extend one**:

- A performance change to code that no case covers needs a new case. Extend the package's `test.mts` before you add another file.
- Benchmark work that repeats per test, assertion, module or file, or that grows with the size of the input. Use a small and a large input, so that a cost that grows faster than the input shows.
- Code that runs once per process needs no benchmark. Time whole runs with `benchmarks/test-file-overhead` instead.

**How to write one**:

- Print results with `createTableReporter` from `benchmarks/createTableReporter.mts`.
- Spawn the built CLI with `timeJest` from `benchmarks/timeJest.mts` when the cost depends on the vm context or on a whole test run, as in `jest-runtime`. Load internal code from `src` through `@babel/register`, as in `jest-haste-map`.
- Generate the input deterministically, keep state from growing between iterations, and assert that the measured code did its work.
- Add `__benchmarks__` to the package's `.npmignore`, and a changeset with `none` for the package.

## Linting

Lint changed files after every edit:

```bash
yarn eslint --cache --fix <files>
```

Full lint (`yarn lint` and `yarn lint-ts-files`) before pushing. ESLint 10.x flat config (`eslint.config.mjs`), with a local plugin at `.eslintplugin/index.mjs` providing `local/no-restricted-types-eventually`, `local/prefer-rest-params-eventually`, `local/prefer-spread-eventually`. Markdown code blocks are linted too.

`yarn lint` does not run the rules that need type information. `yarn lint-ts-files` runs them (`scripts/lintTs.mjs`) on the `src/` of every TypeScript package outside its `packagesNotToTest` list, and accepts `--fix`. It works without a build. CI runs it in the "TypeScript Compatibility" job, so a branch can pass `yarn lint` and still fail CI.

### Hard rules (CI fails)

- **`graceful-fs`, never `fs`/`node:fs`** — both are banned by `no-restricted-imports`.
- **`globalThis`, never `global`** — banned by `no-restricted-globals`.
- **`node:` protocol** for Node built-ins in source files (`import * as path from 'node:path'`). **Exception**: `expect`, `expect-utils`, `jest-matcher-utils`, `jest-message-util`, `jest-pattern`, `jest-regex-util`, `jest-util` are consumed by webpack/browser bundles — they must NOT use `node:`. ESLint enforces this with `no-restricted-syntax` (see CHANGELOG #16167).
- **`sort-keys`** alphabetical in source. Off in tests.
- **`import-x/order`** alphabetical within groups (`builtin → external → internal → parent → sibling → index`, `newlines-between: never`). Auto-fix handles it.
- **No `Function` type, no `Boolean`/`Number`/`Object`/`String`/`Symbol` wrappers** — primitives only. `yarn lint` rejects the wrappers, but only `yarn lint-ts-files` rejects `Function`.
- **Copyright header** on every `.js`/`.ts`/`.tsx`/`.mjs`/`.cjs`:
  ```javascript
  /**
   * Copyright (c) Meta Platforms, Inc. and affiliates.
   *
   * This source code is licensed under the MIT license found in the
   * LICENSE file in the root directory of this source tree.
   */
  ```
  Enforced by `yarn check-copyright-headers`.

### Prettier

`bracketSpacing: false`, `singleQuote: true`, `trailingComma: 'all'`, `arrowParens: 'avoid'`. Let `yarn lint:fix` (JS and TS) and `yarn lint:prettier` (all other files) rewrite — never hand-format.

## Mock typing patterns

Always typed:

```ts
jest.fn<typeof someFn>(); // explicit
jest.fn((arg: T) => result); // inferred from impl
const Mocked = X as jest.MockedClass<typeof X>; // module-mocked class
jest.mocked(obj.method).mockReturnValue(x); // typed cast for already-mocked
```

Never:

```ts
jest.fn().mockReturnValue(x); // widens to UnknownFunction
(x as jest.Mock).mockReturnValue(y); // cast soup
({foo: jest.fn()}) as unknown as Real; // construct typed instead
```

`beforeEach(() => jest.clearAllMocks())` fails `typecheck:tests` (return type widens). Use a block body: `beforeEach(() => { jest.clearAllMocks(); })`.

`mockClear()` resets call records only. `mockReset()` also clears implementations/return values. `mockRestore()` additionally restores the original (only meaningful for `spyOn`). The config options `clearMocks`/`resetMocks`/`restoreMocks` apply the corresponding operation before each test automatically.

Reference patterns live in `packages/jest-mock/__typetests__/mock-functions.test.ts` and `packages/jest-runtime/src/internals/__tests__/*.test.ts`.

## Code patterns

### Class extraction & DI

When a class has more than three deps, take a constructor options bag named `*Options` (not `*Deps`). One `private readonly x: T` field per dep — never a single `deps: Options` bag. Methods read fields directly (`this.resolution.resolveCjs(...)`, not `const {resolution} = this`). Initialize a field in the constructor body when its initializer closes over `this` or another field (declaration-time initializers run before the body and capture `undefined`).

Don't group unrelated deps into nested bags to shrink the arg count. If the bag gets long, the class is doing too much — decompose.

### Encapsulation

The encapsulation boundary that matters is "what the top-level consumer sees", not "every internal class has a pristine API". A composing class can own state-holder classes with looser file-local APIs. When a passthrough wrapper looks redundant, find a semantic alternative — don't fix it by exposing the private state it was hiding.

### Identifiers and comments

No abbreviated names: `requireFn` not `req`, `resolution` not `r`, `(from, name) => ...` not `(f, n) => ...`.

Default to no comments. Only justify a non-obvious WHY (hidden constraint, subtle invariant, workaround for a specific bug, surprising behaviour). Don't explain WHAT — names carry that. Don't reference current PRs/callers ("used by X", "see PR #16084") — those belong in PR descriptions and rot. When inserting a new declaration above an existing block, check the line above isn't a doc comment that would now bind to your declaration.

### Error handling

Use `isError` from `jest-util` to narrow thrown values — don't cast `e as Error`. Don't throw exceptions for control flow; prefer explicit capability predicates over try/catch-as-probe. Validate at system boundaries (user input, external APIs); trust internal code.

### Refactor PRs

Not obligated to be strictly behaviour-preserving — surfacing latent bugs is part of the value. Fix correctness issues inline, back them with regression tests. Don't amend commits during review; stack follow-ups as new commits. When a task spans multiple logical groups, one commit per group.

## How the pieces fit

A test run flows top-to-bottom through:

```
jest-cli         — CLI args
jest-config      — load + normalize user config (validated by jest-validate against jest-schemas)
jest-core        — orchestration: haste map, sequencing, worker spawning, output
jest-runner      — per-worker test execution
jest-runtime     — module loading, mocking, ESM/CJS interop, runs user code
jest-circus      — default test framework (jest-jasmine2 is the legacy alternative)
expect           — assertions; formats failures via jest-matcher-utils, jest-diff, pretty-format
jest-reporters   — final output (default, GitHub, junit, …)
```

Cross-cutting infrastructure used by multiple stages:

- `jest-haste-map` — file crawl + module map (Watchman or Node fs)
- `jest-resolve` — module resolution
- `@jest/transform` — transform pipeline; `babel-jest` is the default
- `jest-worker` — worker pool
- `jest-environment-node` / `jest-environment-jsdom` — VM context + globals
- `jest-mock` — `jest.fn`/`jest.spyOn` implementation
- `jest-fake-timers` — `jest.useFakeTimers()`
- `jest-snapshot` / `@jest/snapshot-utils` — snapshot matchers and file I/O
- `jest-watcher` — `--watch` UI/state
- `jest-changed-files` / `jest-resolve-dependencies` — `--onlyChanged`, `--onlyFailures`
- `jest-message-util` — stack trace + error formatting
- `jest-types`, `jest-util` — shared types and small utilities (`isError`, `invariant`, `deepCyclicCopy`, …)

Where to start by goal:

| Goal | Start in | Likely also touches |
| --- | --- | --- |
| Add/change a CLI flag | `jest-cli/src/args.ts` | `jest-config`, `jest-types` |
| Add/change a config option | `jest-schemas/src/raw-types.ts` + `jest-config/src/Descriptions.ts` | `jest-validate`, `jest-types`, `docs/Configuration.md` |
| Change a matcher | `expect/src/matchers.ts` (or `asymmetricMatchers.ts`, `spyMatchers.ts`) | `expect-utils`, `jest-matcher-utils` |
| Change snapshot behavior | `jest-snapshot/src/*.ts` | `@jest/snapshot-utils`, `pretty-format` |
| Change reporter output | `jest-reporters/src/<Reporter>Reporter.ts` | `jest-message-util`, `pretty-format` |
| Change module loading / mocking | `jest-runtime/src/index.ts` + `internals/` | `jest-resolve`, `jest-mock`, `@jest/transform` |
| Change module resolution | `jest-resolve/src/resolver.ts` + `defaultResolver.ts` | possibly `jest-runtime`, `jest-haste-map` |
| Change file crawl / watch | `jest-haste-map/src/crawlers/` or `watchers/` | `jest-worker` |
| Change transform pipeline | `@jest/transform/src/ScriptTransformer.ts` | individual transformers (`babel-jest`, etc.) |
| Change test-environment globals | `jest-environment-node` / `jest-environment-jsdom` | `jest-runtime` (consumer) |
| Change worker scheduling | `jest-runner/src/runTest.ts` + `testWorker.ts` | `jest-worker`, `@jest/test-sequencer` |
| Change timer mocking | `jest-fake-timers/src/*.ts` | `jest-runtime` (wiring) |
| Change mock function behavior | `jest-mock/src/index.ts` | `jest-runtime` (wiring) |

Tracing tips:

- A public-API behaviour change typically needs: code in the implementing package, types in `jest-types` + `jest-schemas`, normalization in `jest-config`, an e2e fixture under `e2e/` exercising the user-visible behaviour, and docs in `docs/`.
- `Runtime` (`jest-runtime/src/index.ts`) is documented as subclassable, and the sync and async ESM paths sit behind capability gates. `packages/jest-runtime/AGENTS.md` has the rules for both.

## Validation checklist before pushing

```bash
yarn eslint --cache --fix <files>     # per edit during development
yarn build:js
FORCE_COLOR=1 yarn jest <affected>     # or add --config jest.config.ci.mjs
yarn build:ts                          # slow, and only `yarn check` needs the types
yarn check                             # the "Static Checks" CI job and the changeset check
yarn lint-ts-files                     # type-aware ESLint, not part of `yarn check`
```

## Yarn constraints

`yarn.config.cjs` defines workspace constraints — same version of any dep across workspaces (except `@types/node`, pinned to `22.x` via `resolutions`), no dep in both `dependencies` and `devDependencies`, public packages need `license`/`repository`/`publishConfig`/`engines`, `main`/`types` start with `./`, no circular dependencies between workspaces (`devDependencies` included), and each package provides the peer dependencies of its dependencies. Run `yarn constraints` to check, `yarn constraints --fix` to repair, `yarn dedupe --check` to catch duplicate versions.

When adding a new dep, use `yarn workspace <pkg> add <dep>` — constraints will reject mismatched versions across the monorepo.

## Common pitfalls

- **Lockfile churn after `yarn install`**: commit it; CI uses `--immutable`.
- **`execFile` mock typing**: heavily overloaded; the inner function won't satisfy `typeof execFile` directly. Use `((_file, _args, cb) => cb(null, ...)) as unknown as typeof execFile` on the impl cast.
- **Peer-dep warnings**: existing ones are expected, but new ones are not — resolve before merging.

## Changesets

A change to a published package needs a file in `.changeset/` that names every changed package. `CHANGELOG.md` and the package changelogs are generated from these files, so never edit them by hand. Format:

```md
---
jest-util: patch
'@jest/core': none
---

Description of the change, in one paragraph
```

- `patch` lands under **Fixes**, `minor` and `major` under **Features**.
- `none` marks a changed package that needs no release. Changes to only tests, Markdown or `devDependencies` need no changeset.
- Use the npm package name (`@jest/core`), not the directory name (`jest-core`).

`yarn check-changesets [base ref]` finds invalid changesets and packages without one. It does not see untracked files. A package whose only change is its `.npmignore` gets a warning, and the check still passes. One logical change per commit; don't squash unrelated work.

## When in doubt

- Some packages have their own `AGENTS.md` with package-specific rules. Read it before you change that package.
- Trust the code over this file. When something contradicts what you see, fix this file as part of your change.
