# `jest-circus` — agent notes

## Architecture

Event-driven. Each global (`describe`, `test`, `beforeEach`, …) synchronously calls `dispatchSync` into `state.ts`, building a `DescribeBlock`/`TestEntry` tree. `run.ts` then walks the tree asynchronously. `eventHandler.ts` is the primary handler; `addEventHandler(handler)` registers additional observers (handlers array lives on `globalThis[EVENT_HANDLERS]` so it survives module isolation).

The entry point for `jest-runner` is `legacy-code-todo-rewrite/jestAdapter.ts`. It calls `initialize` from `jestAdapterInit.ts`, which installs globals and wires snapshot state, then runs `setupFilesAfterEnv`, then calls `runAndTransformResultsToJestFormat`, which runs the tests and converts the result to a `TestResult`.

## Non-obvious behaviours

**`describe` callbacks must be synchronous.** Returning a Promise throws immediately. Use `beforeAll` for async setup.

**`test.failing` inverts at the dispatch layer.** A throwing body → `test_fn_success`; a passing body → `test_fn_failure`. `jest-snapshot`'s `State.match` also reads `testFailing` to accept snapshot mismatches. Don't add another inversion on top.

**Concurrent tests share their `beforeEach`/`afterEach` hooks.** Each hook runs in the async context of its test, and one `Hook` object can run several times at once, so don't keep state of an invocation on it. The hook in `jestAdapter.ts` for `clearMocks`, `resetMocks`, `restoreMocks` and `resetModules` skips concurrent tests. Concurrent tests are batched with `pLimit(state.maxConcurrency)` (default 5).

**Retry symbols are read at describe-block start.** `jest.retryTimes(n)` writes `globalThis[RETRY_TIMES]`; `RETRY_IMMEDIATELY` and `WAIT_BEFORE_RETRY` refine timing. Changing them mid-suite only affects not-yet-started describe blocks.

**Fake timers end with the test that turned them on.** `makeFakeTimersHandler` in `jestAdapterInit.ts` compares `test_start` with `test_done`. Fake timers that were on before the test stay on, and `test.concurrent` is skipped because those tests share the timers.

**Uncaught exceptions are captured, not fatal.** `injectGlobalErrorHandlers` (called once per test file, at `setup`) replaces the process `uncaughtException`/`unhandledRejection`/`rejectionHandled` listeners with ones that call `dispatchSync({name: 'error', ...})`. `restoreGlobalErrorHandlers` puts the originals back at `teardown`. This converts host-process crashes into per-test failures. `jestAdapter.ts` dispatches `teardown` on the failure path too: the listeners are functions from the test file's vm context, so one left on `process` keeps that file's environment alive.

## Tests

`e2e/__tests__/circus*.test.ts` (`circusConcurrent.test.ts` and so on) for integration behaviour. `src/__tests__/` for utilities. The legacy runner (`jest-jasmine2`) is a sibling package — kept for compatibility but not the default.

## Benchmark

Run it when you change event dispatching, the test tree or how tests and hooks run. It spawns the built CLI, so run `yarn build:js` first:

```bash
node packages/jest-circus/__benchmarks__/test.mts # every case, with 10,000 and 50,000 tests
node packages/jest-circus/__benchmarks__/test.mts flat # or concurrent, fixtures, hooks, nested, nestedFixtures
node packages/jest-circus/__benchmarks__/test.mts 10000 flat # one size
```

If `per test` is clearly higher at 50,000 tests than at 10,000, a cost grows faster than the number of tests. Read the `tests` column, not `total`. Use `yarn compare-benchmark` to compare two revisions.

`heap per test` is what a test still holds when the file's tests are done. Read it when you change what the test tree, a `TestEntry` or a per-test store keeps.

When you change `testExecutionContext.ts` or what `teardown` cleans up, run `packages/jest-runner/__benchmarks__/test.mts` with Node 22 instead. It runs many async test files in one process, and shows whether each file makes the next ones slower. An `AsyncLocalStorage` that stays enabled is visible only before Node 24, so a good result on Node 24 or later does not rule it out. Its `heap growth per file` shows whether a file's environment stays alive after `teardown`: about 9 KB is normal, and a kept environment adds hundreds of KB.
