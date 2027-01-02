# jest-util

## 31.0.0-next.0

### Major Changes

- Drop support for Node.js versions 18, 20 and 25. The supported range is `^22.22.2 || ^24.15.0 || >=26.0.0` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Drop support for `typescript@5.4`, `5.5` and `5.6`, minimum version is now `5.7` ([#16628](https://github.com/jestjs/jest/pull/16628))

### Minor Changes

- Use each test file's own `globalsCleanup` mode instead of the mode of the first file that ran in the same process ([#16898](https://github.com/jestjs/jest/pull/16898))
- Write the escape sequences of watch mode without `ansi-escapes` ([#16879](https://github.com/jestjs/jest/pull/16879))
- Honor `--preserve-symlinks` and `NODE_PRESERVE_SYMLINKS` in the path given to transformers, and in `module.paths` and `require.resolve.paths`. Also recognize `--preserve_symlinks`, a quoted flag in `NODE_OPTIONS` and `--no-preserve-symlinks`. `jest-util` exports the check as `shouldPreserveSymlinks` ([#16950](https://github.com/jestjs/jest/pull/16950))

### Patch Changes

- Stop `globalsCleanup: 'soft'` from overflowing the stack on a write to a soft-deleted data property, and keep a write through a derived object on that object ([#16550](https://github.com/jestjs/jest/pull/16550))
- Keep the `stack` of errors in `failureDetails`, and stop failed test files from staying in memory with `--runInBand` ([#16738](https://github.com/jestjs/jest/pull/16738))
- Declare every dependency that the published types use. `jest` now also declares `jest-config`, which it loads at runtime ([#16889](https://github.com/jestjs/jest/pull/16889))
- Let tests on Windows delete symbol properties from `process.env` ([#16679](https://github.com/jestjs/jest/pull/16679))
- Remove code for Node.js versions that Jest no longer supports ([#16881](https://github.com/jestjs/jest/pull/16881))
- Keep using the original `Object`, `Array` and `ArrayBuffer` when a test replaces them, which also makes equality checks and value formatting faster inside test files ([#16770](https://github.com/jestjs/jest/pull/16770))
- Make `deepCyclicCopy` about four times faster on plain objects, and capture the stack of an `ErrorWithStack` once instead of twice. Both run for every test, so files with many tests finish sooner ([#16713](https://github.com/jestjs/jest/pull/16713))
- Skip values whose properties are all protected during globals cleanup, so a large array on `globalThis` no longer makes the teardown of a test file take quadratic time. With `'on'`, delete all elements of an array at once. With `'soft'`, leave arrays as they are, without a warning ([#16691](https://github.com/jestjs/jest/pull/16691))
- Remove the Node.js 12 fallback for setting `Symbol.toStringTag` on the sandboxed `process` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Give each test file's `process` its own `exitCode`, so a test setting `process.exitCode` no longer changes Jest's exit code when tests run in band on Node 20+ ([#16610](https://github.com/jestjs/jest/pull/16610))
- Call the getters and setters of soft-deleted properties with the right `this`, so `globalsCleanup: 'soft'` no longer breaks accessors that read or write other properties of their object ([#16550](https://github.com/jestjs/jest/pull/16550))
- Fix errors in the published types. Those of `@jest/reporters`, `jest-util` and `jest-watcher` no longer need `esModuleInterop` or `allowSyntheticDefaultImports`. In `babel-plugin-jest-hoist` and `jest-each`, the Babel and globals parameters had an invalid type, so TypeScript now checks the argument of `each.withGlobal` ([#16889](https://github.com/jestjs/jest/pull/16889))
- Update `@types/node` to v22 and use `@tsconfig/node22` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Updated dependencies [[`1bf9199`](https://github.com/jestjs/jest/commit/1bf9199d72b69213fb0420cf589ff5e2339b1bf9), [`6c7351a`](https://github.com/jestjs/jest/commit/6c7351af601646eee71f065d79ebd78304768776), [`6203757`](https://github.com/jestjs/jest/commit/62037576a3c4dcb97ccfdc7f0d9a7395845013be), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`fb27b8c`](https://github.com/jestjs/jest/commit/fb27b8cd4ff5a350c8735721b16fdfb1cdbde1d3), [`3f4074a`](https://github.com/jestjs/jest/commit/3f4074a98791e6303a5d727fe039a760852fd54a), [`5341494`](https://github.com/jestjs/jest/commit/5341494584f55c5533cc1562755faa592654b005), [`0788dc5`](https://github.com/jestjs/jest/commit/0788dc5b698ec632504a0a277eb7cf218f6e92ee), [`5341494`](https://github.com/jestjs/jest/commit/5341494584f55c5533cc1562755faa592654b005), [`9b47417`](https://github.com/jestjs/jest/commit/9b474177f0db0e5ad1bb97b807b9bc64f6f7117f), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7)]:
  - @jest/types@31.0.0-next.0
