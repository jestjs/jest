# Benchmarks — agent notes

These rules are for the benchmarks in `packages/<name>/__benchmarks__/test.mts` and for the helpers in this folder.

- Print results with `createTableReporter` from `benchmarks/createTableReporter.mts`.
- Spawn the built CLI with `timeJest` from `benchmarks/timeJest.mts` when the cost depends on the vm context or on a whole test run, as in `jest-runtime`. Load internal code from `src` through `@babel/register`, as in `jest-haste-map`.
- Generate the input deterministically, keep state from growing between iterations, and assert that the measured code did its work.
- Add `__benchmarks__` to the package's `.npmignore` if it is missing, with a changeset that has `none` for the package.
