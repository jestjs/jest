# jest-validate

## 31.0.0-next.0

### Major Changes

- Keep `export {};` in bundled type definitions, so internal declarations such as `TestScheduler` from `@jest/core` are no longer exposed as exports ([#16604](https://github.com/jestjs/jest/pull/16604))
- Drop support for Node.js versions 18, 20 and 25. The supported range is `^22.22.2 || ^24.15.0 || >=26.0.0` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Drop support for `typescript@5.4`, `5.5` and `5.6`, minimum version is now `5.7` ([#16628](https://github.com/jestjs/jest/pull/16628))

### Patch Changes

- Declare every dependency that the published types use. `jest` now also declares `jest-config`, which it loads at runtime ([#16889](https://github.com/jestjs/jest/pull/16889))
- Print the `comment` option in the error for a `maxWorkers` value of the wrong type ([#16901](https://github.com/jestjs/jest/pull/16901))
- Update `@types/node` to v22 and use `@tsconfig/node22` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Updated dependencies [[`e91be66`](https://github.com/jestjs/jest/commit/e91be6606eaaa1218d23e5cec2be55b4344deab2), [`b29b21c`](https://github.com/jestjs/jest/commit/b29b21c7bf6b3aaec1b23734e63722756a5447f8), [`a6e8d81`](https://github.com/jestjs/jest/commit/a6e8d8170502aa31fc319af86147d5092e6faba5), [`1bf9199`](https://github.com/jestjs/jest/commit/1bf9199d72b69213fb0420cf589ff5e2339b1bf9), [`5c746ca`](https://github.com/jestjs/jest/commit/5c746ca6e113b55fa12ded89313328f93fa91713), [`6c7351a`](https://github.com/jestjs/jest/commit/6c7351af601646eee71f065d79ebd78304768776), [`6203757`](https://github.com/jestjs/jest/commit/62037576a3c4dcb97ccfdc7f0d9a7395845013be), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`54d5f2d`](https://github.com/jestjs/jest/commit/54d5f2d4f14dd7a149b074c219e322c3204140d0), [`4b85fca`](https://github.com/jestjs/jest/commit/4b85fca625bcb71a9b21d43972c3a99a0c717eee), [`fb27b8c`](https://github.com/jestjs/jest/commit/fb27b8cd4ff5a350c8735721b16fdfb1cdbde1d3), [`f2e3f44`](https://github.com/jestjs/jest/commit/f2e3f44c1ee6a2650f350cc61914303ccbadce7d), [`793b00f`](https://github.com/jestjs/jest/commit/793b00f42dfbb216220affdf375bf35176b1dd26), [`359f1f2`](https://github.com/jestjs/jest/commit/359f1f20defa968b454f17cae9c973c298352207), [`0f40113`](https://github.com/jestjs/jest/commit/0f40113c3fcc41b41bb4ad9fd7ee8157d3fa2fbb), [`3f4074a`](https://github.com/jestjs/jest/commit/3f4074a98791e6303a5d727fe039a760852fd54a), [`5341494`](https://github.com/jestjs/jest/commit/5341494584f55c5533cc1562755faa592654b005), [`0788dc5`](https://github.com/jestjs/jest/commit/0788dc5b698ec632504a0a277eb7cf218f6e92ee), [`5341494`](https://github.com/jestjs/jest/commit/5341494584f55c5533cc1562755faa592654b005), [`f654c81`](https://github.com/jestjs/jest/commit/f654c81f70cc936682c49f5887600f33599c8344), [`9b47417`](https://github.com/jestjs/jest/commit/9b474177f0db0e5ad1bb97b807b9bc64f6f7117f), [`4df6949`](https://github.com/jestjs/jest/commit/4df694937c00a7190745d35a4cca067b8770e9ca), [`0f40113`](https://github.com/jestjs/jest/commit/0f40113c3fcc41b41bb4ad9fd7ee8157d3fa2fbb), [`e0c48c2`](https://github.com/jestjs/jest/commit/e0c48c21d776e0fa9b6c1d1cad945673463ec376), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7)]:
  - pretty-format@31.0.0-next.0
  - @jest/types@31.0.0-next.0
  - @jest/get-type@31.0.0-next.0
