# jest-util

## 31.0.0-next.0

### Major Changes

- Drop support for Node.js versions 18, 20 and 25. The supported range is `^22.22.2 || ^24.15.0 || >=26.0.0` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Drop support for `typescript@5.4`, `5.5` and `5.6`, minimum version is now `5.7` ([#16628](https://github.com/jestjs/jest/pull/16628))

### Patch Changes

- Stop `globalsCleanup: 'soft'` from overflowing the stack on a write to a soft-deleted data property, and keep a write through a derived object on that object ([#16550](https://github.com/jestjs/jest/pull/16550))
- Keep the `stack` of errors in `failureDetails`, and stop failed test files from staying in memory with `--runInBand` ([#16738](https://github.com/jestjs/jest/pull/16738))
- Let tests on Windows delete symbol properties from `process.env` ([#16679](https://github.com/jestjs/jest/pull/16679))
- Make `deepCyclicCopy` about four times faster on plain objects, and capture the stack of an `ErrorWithStack` once instead of twice. Both run for every test, so files with many tests finish sooner ([#16713](https://github.com/jestjs/jest/pull/16713))
- Skip values whose properties are all protected during globals cleanup, so a large array on `globalThis` no longer makes the teardown of a test file take quadratic time ([#16691](https://github.com/jestjs/jest/pull/16691))
- Remove the Node.js 12 fallback for setting `Symbol.toStringTag` on the sandboxed `process` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Give each test file's `process` its own `exitCode`, so a test setting `process.exitCode` no longer changes Jest's exit code when tests run in band on Node 20+ ([#16610](https://github.com/jestjs/jest/pull/16610))
- Call the getters and setters of soft-deleted properties with the right `this`, so `globalsCleanup: 'soft'` no longer breaks accessors that read or write other properties of their object ([#16550](https://github.com/jestjs/jest/pull/16550))
- Update `@types/node` to v22 and use `@tsconfig/node22` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Updated dependencies [[`1bf9199`](https://github.com/jestjs/jest/commit/1bf9199d72b69213fb0420cf589ff5e2339b1bf9), [`6c7351a`](https://github.com/jestjs/jest/commit/6c7351af601646eee71f065d79ebd78304768776), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7)]:
  - @jest/types@31.0.0-next.0
