# @jest/transform

## 31.0.0-next.0

### Major Changes

- Instrument every file Jest selects for coverage: `babel-plugin-istanbul` skipped the files outside the working directory, which lost coverage when Jest ran from a subfolder, the files outside `rootDir` when Jest itself instrumented them, and the files below a `node_modules` folder ([#16724](https://github.com/jestjs/jest/pull/16724))
- Drop support for Node.js versions 18, 20 and 25. The supported range is `^22.22.2 || ^24.15.0 || >=26.0.0` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Drop support for `typescript@5.4`, `5.5` and `5.6`, minimum version is now `5.7` ([#16628](https://github.com/jestjs/jest/pull/16628))

### Patch Changes

- Don't write transformed code to the cache directory when `cache` is disabled (e.g. `--no-cache`), unless it replaces an existing entry; source maps are still written ([#16464](https://github.com/jestjs/jest/pull/16464))
- Treat `EPERM` as a cache miss on Windows during cache read to tolerate concurrent worker file renames ([#16535](https://github.com/jestjs/jest/pull/16535))
- Use Node's built-in `module.registerHooks()` instead of `pirates` to transform `globalSetup`, `globalTeardown`, runners and test environments. CommonJS files can still `require` a transformed file without its extension, such as `helper.ts` through `./helper` ([#16703](https://github.com/jestjs/jest/pull/16703))
- Write transform cache files with fewer file system calls, which makes runs without a cache faster, and drop the `write-file-atomic` dependency ([#16760](https://github.com/jestjs/jest/pull/16760))
- Key the transform cache on `instrument`, so a run with coverage no longer reads uninstrumented code cached under a transformer's `getCacheKey` that ignores it ([#16722](https://github.com/jestjs/jest/pull/16722))
- Return `sourceMapPath: null` for code read from the transform cache when the transform wrote no source map, as a fresh transform does, instead of the path of a file that does not exist ([#16722](https://github.com/jestjs/jest/pull/16722))
- Remove the check for `module.stripTypeScriptTypes()`, which every supported Node.js version has ([#16628](https://github.com/jestjs/jest/pull/16628))
- Update `@types/node` to v22 and use `@tsconfig/node22` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Updated dependencies [[`f359c9c`](https://github.com/jestjs/jest/commit/f359c9ccc04de7801ce7bb0daa59b4eac170d0a8), [`c2275e1`](https://github.com/jestjs/jest/commit/c2275e1b93856044c29e654108040e4f5437257b), [`33a06b7`](https://github.com/jestjs/jest/commit/33a06b799320dc1d729fc07534d31e14c80a9ea0), [`740cfc8`](https://github.com/jestjs/jest/commit/740cfc8a42bec4d4ca657afe839ed49f28a4b362), [`1bf9199`](https://github.com/jestjs/jest/commit/1bf9199d72b69213fb0420cf589ff5e2339b1bf9), [`6c7351a`](https://github.com/jestjs/jest/commit/6c7351af601646eee71f065d79ebd78304768776), [`411d7b6`](https://github.com/jestjs/jest/commit/411d7b65c4da5434d7190c193c5534b208b65e2b), [`86b2a48`](https://github.com/jestjs/jest/commit/86b2a481da1cae42deed7a71c8d3f24762f8d7ff), [`ad5d13b`](https://github.com/jestjs/jest/commit/ad5d13bfccc8096696d57ceaaaf406d1287476f7), [`74e6593`](https://github.com/jestjs/jest/commit/74e6593d26f4d81e69f7e65afec1f4b4abad1bc2), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`86198a0`](https://github.com/jestjs/jest/commit/86198a0f4d02efef2a9e4d941cd73b53a9878f53), [`4b85fca`](https://github.com/jestjs/jest/commit/4b85fca625bcb71a9b21d43972c3a99a0c717eee), [`4bc7fa5`](https://github.com/jestjs/jest/commit/4bc7fa54635c5a3e67529460ec6946d041d4a329), [`2c745d2`](https://github.com/jestjs/jest/commit/2c745d2c818171c5e5c7656b0b412328ca83d22f), [`38a07e3`](https://github.com/jestjs/jest/commit/38a07e318c9e9b1802c2ed28caa1325b142f5119), [`0daa6f7`](https://github.com/jestjs/jest/commit/0daa6f79ad16ed2733efdda73a2c96fee8552596), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`5fbbb07`](https://github.com/jestjs/jest/commit/5fbbb070ecec5ebb0bf14273aea048c8825d12f0), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`c2275e1`](https://github.com/jestjs/jest/commit/c2275e1b93856044c29e654108040e4f5437257b), [`4d2a886`](https://github.com/jestjs/jest/commit/4d2a886ae6028bfda933bda9349cb8cb4fc392cc), [`e0c48c2`](https://github.com/jestjs/jest/commit/e0c48c21d776e0fa9b6c1d1cad945673463ec376), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7)]:
  - jest-haste-map@31.0.0-next.0
  - jest-util@31.0.0-next.0
  - @jest/types@31.0.0-next.0
  - jest-regex-util@31.0.0-next.0
