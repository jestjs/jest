# @jest/types

## 31.0.0-next.0

### Major Changes

- Drop support for Node.js versions 18, 20 and 25. The supported range is `^22.22.2 || ^24.15.0 || >=26.0.0` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Drop support for `typescript@5.4`, `5.5` and `5.6`, minimum version is now `5.7` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Release test and hook functions when their `describe` block finishes, so most of the variables they use no longer stay in memory until the test file ends ([#17012](https://github.com/jestjs/jest/pull/17012))
- Remove `Circus.DescribeBlock.tests`; read `children` instead ([#16635](https://github.com/jestjs/jest/pull/16635))
- Remove the `sandboxInjectedGlobals` option. `jest-environment-node` and `jest-environment-jsdom` run tests with an ordinary global object, where reading a global is as fast as reading an injected one ([#17026](https://github.com/jestjs/jest/pull/17026))
- `GlobalConfig.workerThreads` is required ([#16635](https://github.com/jestjs/jest/pull/16635))
- Run `beforeEach` and `afterEach` hooks for `test.concurrent` tests, which skipped them without a warning. The `seenDone` property is removed from `Circus.Hook` and `Circus.TestEntry` ([#16785](https://github.com/jestjs/jest/pull/16785))

### Minor Changes

- Add the `cause` and `errors` of an error that a test file throws while loading to `testExecError` ([#16777](https://github.com/jestjs/jest/pull/16777))
- List the tests and `beforeAll` hooks that passed on a retry in the summary, and add `failedAttempts` and `retriedSetups` to test results ([#16986](https://github.com/jestjs/jest/pull/16986))

### Patch Changes

- Update `@types/node` to v22 and use `@tsconfig/node22` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Updated dependencies [[`1bf9199`](https://github.com/jestjs/jest/commit/1bf9199d72b69213fb0420cf589ff5e2339b1bf9), [`4b2388f`](https://github.com/jestjs/jest/commit/4b2388f00397ad1bc83f4d6569f41b8ded9ba5d3), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`0788dc5`](https://github.com/jestjs/jest/commit/0788dc5b698ec632504a0a277eb7cf218f6e92ee), [`b79c1c7`](https://github.com/jestjs/jest/commit/b79c1c7561b841e49a24ef13278f62cc931d7148), [`e0c48c2`](https://github.com/jestjs/jest/commit/e0c48c21d776e0fa9b6c1d1cad945673463ec376), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7)]:
  - @jest/schemas@31.0.0-next.0
  - @jest/pattern@31.0.0-next.0
