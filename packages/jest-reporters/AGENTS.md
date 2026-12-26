# `jest-reporters` — agent notes

## The `Reporter` interface

All methods are optional — implement only what you need:

```ts
interface Reporter {
  onRunStart?(results, options): Promise<void> | void;
  onTestFileStart?(test): Promise<void> | void; // alias: onTestStart
  onTestCaseStart?(test, info): Promise<void> | void;
  onTestCaseResult?(test, result): Promise<void> | void;
  onTestFileResult?(test, result, aggregated): Promise<void> | void; // alias: onTestResult
  onRunComplete?(contexts, results): Promise<void> | void;
  getLastError?(): Error | void;
}
```

Call order within a file: `onTestFileStart` → per-test `onTestCaseStart`/`onTestCaseResult` → `onTestFileResult`.

**`getLastError()`**: store an error here (via `this._setError(err)` from `BaseReporter`) to signal a non-fatal failure that should make the run exit non-zero. Checked after `onRunComplete`.

## Configuring reporters

Constructor receives `(globalConfig, reporterOptions, reporterContext)`. `SummaryReporter` is always appended by jest-core. Without `'default'` in the list, `DefaultReporter` is not added.

## Built-in reporters worth knowing

**`DefaultReporter`**: buffers per-file output and flushes atomically on `onTestFileResult`, preventing interleaving from parallel workers. It wraps `process.stdout`/`stderr`.

**`AgentReporter`**: extends `DefaultReporter` but suppresses all buffering, status rendering, and `onTestStart`. Only prints failing tests, warnings and the final summary. When the config has no `reporters`, `jest-core`'s `TestScheduler` uses it in place of `DefaultReporter` if one of its `AGENT_ENV_VARS` (`AI_AGENT`, `CLAUDECODE`, …) is set.

**`CoverageReporter`**: runs after all test workers finish. For `coverageProvider: 'babel'`, reads `global.__coverage__` from test results. For `'v8'`, reads V8 coverage data. `generateEmptyCoverage()` synthesises all-zero coverage for files never `require()`d.

## Hard rules

- Write to `stderr`, not `stdout`. `BaseReporter.log()` writes to `stderr`; preserve `stdout` for test output.
- Don't throw from reporter methods — catch and use `_setError()` instead.
- `reporterContext.startRun(globalConfig)` triggers a re-run in watch mode only; don't call it outside watch mode.

## Benchmark

Run it when you change `CoverageMerger`, `CoverageReporter`, or `copyCoverage` and `V8CoverageCollector` in `jest-runtime` (`packages/jest-runtime/src/internals/`). Run `yarn build:js` once first:

```bash
node --allow-natives-syntax packages/jest-reporters/__benchmarks__/test.mts
```

It loads all of them from `src` through Babel, so edits to them need no new build. Other packages load from `build/`. The coverage comes from generated modules. Before it measures, the script checks the merged counts for both providers, and that `CoverageMerger` doesn't call Istanbul's merge. It also checks which scripts `V8CoverageCollector` keeps, and which files a glob in `coverageThreshold` matches.
