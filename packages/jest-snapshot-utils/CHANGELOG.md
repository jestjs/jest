# @jest/snapshot-utils

## 31.0.0-next.0

### Major Changes

- Drop support for Node.js versions 18, 20 and 25. The supported range is `^22.22.2 || ^24.15.0 || >=26.0.0` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Drop support for `typescript@5.4`, `5.5` and `5.6`, minimum version is now `5.7` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Fail tests whose snapshot file cannot be read, instead of writing the file again ([#16845](https://github.com/jestjs/jest/pull/16845))

### Minor Changes

- Move the `EXTENSION` constant into `@jest/snapshot-utils`, so `jest-runtime` no longer depends on `jest-snapshot` ([#16453](https://github.com/jestjs/jest/pull/16453))

### Patch Changes

- Exclude `src`, `tsconfig.json`, and `api-extractor.json` from published packages ([#16642](https://github.com/jestjs/jest/pull/16642))
- Keep using the original `Object`, `Array` and `ArrayBuffer` when a test replaces them, which also makes equality checks and value formatting faster inside test files ([#16770](https://github.com/jestjs/jest/pull/16770))
- Load faster in every test file: import the used functions of `graceful-fs` and `path` by name, which avoids a copy of the whole module, and load `ansi-styles` in `pretty-format` only when `highlight` is on. A test that mocks `fs.existsSync` no longer affects how `jest-snapshot` matches a stored snapshot ([#17017](https://github.com/jestjs/jest/pull/17017))
- Replace the `natural-compare` dependency with `natural-compare-lite`, which sorts the keys of a snapshot file the same way ([#17017](https://github.com/jestjs/jest/pull/17017))
- Update `@types/node` to v22 and use `@tsconfig/node22` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Updated dependencies [[`1bf9199`](https://github.com/jestjs/jest/commit/1bf9199d72b69213fb0420cf589ff5e2339b1bf9), [`6c7351a`](https://github.com/jestjs/jest/commit/6c7351af601646eee71f065d79ebd78304768776), [`6203757`](https://github.com/jestjs/jest/commit/62037576a3c4dcb97ccfdc7f0d9a7395845013be), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`fb27b8c`](https://github.com/jestjs/jest/commit/fb27b8cd4ff5a350c8735721b16fdfb1cdbde1d3), [`3f4074a`](https://github.com/jestjs/jest/commit/3f4074a98791e6303a5d727fe039a760852fd54a), [`5341494`](https://github.com/jestjs/jest/commit/5341494584f55c5533cc1562755faa592654b005), [`0788dc5`](https://github.com/jestjs/jest/commit/0788dc5b698ec632504a0a277eb7cf218f6e92ee), [`5341494`](https://github.com/jestjs/jest/commit/5341494584f55c5533cc1562755faa592654b005), [`9b47417`](https://github.com/jestjs/jest/commit/9b474177f0db0e5ad1bb97b807b9bc64f6f7117f), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7)]:
  - @jest/types@31.0.0-next.0
