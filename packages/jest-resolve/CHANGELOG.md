# jest-resolve

## 31.0.0-next.0

### Major Changes

- Drop support for Node.js versions 18, 20 and 25. The supported range is `^22.22.2 || ^24.15.0 || >=26.0.0` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Drop support for `typescript@5.4`, `5.5` and `5.6`, minimum version is now `5.7` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Load Jest's own modules and their dependencies with the default resolver, so a custom `resolver` no longer has to handle them ([#16656](https://github.com/jestjs/jest/pull/16656))

### Minor Changes

- Keep mocks of different relative paths apart when `moduleNameMapper` maps them to one file, and warn when a mock of an aliased name also applies to other names, or when an alias with the file name of a mocked path has no mock of its own. A mock of `./image1.png` no longer applies to `./image2.png`, to an alias such as `@/image1.png`, or to code that loads the mapped file directly: mock each name that the code under test loads, or mock the mapped file to cover all of them ([#16775](https://github.com/jestjs/jest/pull/16775))
- Reuse module and manual mock lookups between the test files a worker runs, instead of repeating them in every file ([#16782](https://github.com/jestjs/jest/pull/16782))

### Patch Changes

- Include Node's global folders at the end of `require.resolve.paths()` again; they had been missing since 30.5.0 ([#16493](https://github.com/jestjs/jest/pull/16493))
- Bump `unrs-resolver` to 1.13.0, which locates its native binding at runtime instead of through a `postinstall` script, so installing Jest no longer reports a blocked build script on npm 12 ([#16527](https://github.com/jestjs/jest/pull/16527))
- Cache the modules that `moduleNameMapper` resolves to, instead of resolving them again for every test file ([#16736](https://github.com/jestjs/jest/pull/16736))
- Stop serializing `extensionsToTreatAsEsm` on every module format check, and stop copying the whole map of transformed sources on every `resetModules()` when collecting V8 coverage ([#16711](https://github.com/jestjs/jest/pull/16711))
- Update `@types/node` to v22 and use `@tsconfig/node22` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Updated dependencies [[`f359c9c`](https://github.com/jestjs/jest/commit/f359c9ccc04de7801ce7bb0daa59b4eac170d0a8), [`c2275e1`](https://github.com/jestjs/jest/commit/c2275e1b93856044c29e654108040e4f5437257b), [`33a06b7`](https://github.com/jestjs/jest/commit/33a06b799320dc1d729fc07534d31e14c80a9ea0), [`740cfc8`](https://github.com/jestjs/jest/commit/740cfc8a42bec4d4ca657afe839ed49f28a4b362), [`1bf9199`](https://github.com/jestjs/jest/commit/1bf9199d72b69213fb0420cf589ff5e2339b1bf9), [`411d7b6`](https://github.com/jestjs/jest/commit/411d7b65c4da5434d7190c193c5534b208b65e2b), [`86b2a48`](https://github.com/jestjs/jest/commit/86b2a481da1cae42deed7a71c8d3f24762f8d7ff), [`ad5d13b`](https://github.com/jestjs/jest/commit/ad5d13bfccc8096696d57ceaaaf406d1287476f7), [`74e6593`](https://github.com/jestjs/jest/commit/74e6593d26f4d81e69f7e65afec1f4b4abad1bc2), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`86198a0`](https://github.com/jestjs/jest/commit/86198a0f4d02efef2a9e4d941cd73b53a9878f53), [`4b85fca`](https://github.com/jestjs/jest/commit/4b85fca625bcb71a9b21d43972c3a99a0c717eee), [`4bc7fa5`](https://github.com/jestjs/jest/commit/4bc7fa54635c5a3e67529460ec6946d041d4a329), [`2c745d2`](https://github.com/jestjs/jest/commit/2c745d2c818171c5e5c7656b0b412328ca83d22f), [`38a07e3`](https://github.com/jestjs/jest/commit/38a07e318c9e9b1802c2ed28caa1325b142f5119), [`0daa6f7`](https://github.com/jestjs/jest/commit/0daa6f79ad16ed2733efdda73a2c96fee8552596), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`5fbbb07`](https://github.com/jestjs/jest/commit/5fbbb070ecec5ebb0bf14273aea048c8825d12f0), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`c2275e1`](https://github.com/jestjs/jest/commit/c2275e1b93856044c29e654108040e4f5437257b), [`4d2a886`](https://github.com/jestjs/jest/commit/4d2a886ae6028bfda933bda9349cb8cb4fc392cc), [`e0c48c2`](https://github.com/jestjs/jest/commit/e0c48c21d776e0fa9b6c1d1cad945673463ec376), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`0ef3f19`](https://github.com/jestjs/jest/commit/0ef3f19124bdfa874254e49faa7d4805bb60737c)]:
  - jest-haste-map@31.0.0-next.0
  - jest-util@31.0.0-next.0
  - jest-validate@31.0.0-next.0
