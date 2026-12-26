# @jest/test-result

## 31.0.0-next.0

### Major Changes

- Keep `export {};` in bundled type definitions, so internal declarations such as `TestScheduler` from `@jest/core` are no longer exposed as exports ([#16604](https://github.com/jestjs/jest/pull/16604))
- Drop support for Node.js versions 18, 20 and 25. The supported range is `^22.22.2 || ^24.15.0 || >=26.0.0` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Drop support for `typescript@5.4`, `5.5` and `5.6`, minimum version is now `5.7` ([#16628](https://github.com/jestjs/jest/pull/16628))

### Minor Changes

- Export `packValue` and `unpackValue`, which convert values such as errors, `Map` and `Date` to JSON and back, `copyAsUnpacked`, which copies a value the same way, and `copyTestResult` and `copyAssertionResult`, which copy results. The type `PackedValue` is exported too ([#16777](https://github.com/jestjs/jest/pull/16777))

### Patch Changes

- Update `collect-v8-coverage` to 1.0.4, so a worker no longer keeps the compiled code of every finished test file when `coverageProvider` is `v8` ([#16647](https://github.com/jestjs/jest/pull/16647))
- Update `@types/node` to v22 and use `@tsconfig/node22` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Updated dependencies [[`c2275e1`](https://github.com/jestjs/jest/commit/c2275e1b93856044c29e654108040e4f5437257b), [`1bf9199`](https://github.com/jestjs/jest/commit/1bf9199d72b69213fb0420cf589ff5e2339b1bf9), [`368911c`](https://github.com/jestjs/jest/commit/368911c4caabaf62c0bd2e162f0d8561d163cb6d), [`6c7351a`](https://github.com/jestjs/jest/commit/6c7351af601646eee71f065d79ebd78304768776), [`411d7b6`](https://github.com/jestjs/jest/commit/411d7b65c4da5434d7190c193c5534b208b65e2b), [`74e6593`](https://github.com/jestjs/jest/commit/74e6593d26f4d81e69f7e65afec1f4b4abad1bc2), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`86198a0`](https://github.com/jestjs/jest/commit/86198a0f4d02efef2a9e4d941cd73b53a9878f53), [`4bc7fa5`](https://github.com/jestjs/jest/commit/4bc7fa54635c5a3e67529460ec6946d041d4a329), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`c2275e1`](https://github.com/jestjs/jest/commit/c2275e1b93856044c29e654108040e4f5437257b), [`e0c48c2`](https://github.com/jestjs/jest/commit/e0c48c21d776e0fa9b6c1d1cad945673463ec376), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7)]:
  - jest-util@31.0.0-next.0
  - @jest/console@31.0.0-next.0
  - @jest/types@31.0.0-next.0
