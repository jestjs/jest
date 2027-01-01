# Benchmarks — agent notes

These rules are for the benchmarks in `packages/<name>/__benchmarks__/test.mts` and for the helpers in this folder.

- Print `bench-node` results with `createTableReporter` from `benchmarks/createTableReporter.mts`.
- `createTableReporter` also passes each mean to `reportResult` from `benchmarks/reportResult.mts`, which is where `yarn compare-benchmark` gets its numbers. If a benchmark prints its results in another way, call `reportResult` for each number that a comparison of two revisions needs. The name must be unique in one run and the same in every revision, so include the size and the metric, as in `flat, 10000 tests: per test`. Leave out other libraries, because a change in Jest does not affect them.
- Spawn the built CLI with `sampleJestWallTimes` from `benchmarks/sampleJestWallTimes.mts` when the cost depends on the vm context or on a whole test run, as in `jest-runtime`. It always turns off the transform cache and the workers, so it cannot measure either: use `runJestWithCpuTime` from `benchmarks/runJestWithCpuTime.mts` for those, or for CPU time. It also passes `--silent`, unless you pass other `args`, as in `jest-console`. To check what a run printed, pass `checkOutput`. Load internal code from `src` through `@babel/register`, as in `jest-haste-map`.
- To check how many tests passed in a `sampleJestWallTimes` run, add `benchmarks/testCountReporter.mts` to the fixture's `reporters`, and pass the expected number as `BENCHMARK_TESTS` in the env.
- To measure the heap of each test file in such a fixture, add `benchmarks/heapUsageReporter.mts` to its `reporters`, and call `runJestWithHeapUsage` from `benchmarks/runJestWithHeapUsage.mts`. It is a separate run, because the forced GC changes the wall time.
- `yarn compare-benchmark` copies this folder and the package's `__benchmarks__/` to a worktree of the base revision. Find Jest and other files of the repository relative to the benchmark, never through the working directory, so that each copy measures its own build.
- Generate the input deterministically, keep state from growing between iterations, and assert that the measured code did its work.
- Add `__benchmarks__` to the package's `.npmignore` if it is missing. A benchmark needs no changeset.
