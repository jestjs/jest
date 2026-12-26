# jest-matcher-utils

## 31.0.0-next.0

### Major Changes

- Keep `export {};` in bundled type definitions, so internal declarations such as `TestScheduler` from `@jest/core` are no longer exposed as exports ([#16604](https://github.com/jestjs/jest/pull/16604))
- Drop support for Node.js versions 18, 20 and 25. The supported range is `^22.22.2 || ^24.15.0 || >=26.0.0` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Drop support for `typescript@5.4`, `5.5` and `5.6`, minimum version is now `5.7` ([#16628](https://github.com/jestjs/jest/pull/16628))

### Patch Changes

- Print a diff instead of throwing when an asymmetric matcher reads private fields of the received object ([#16512](https://github.com/jestjs/jest/pull/16512))
- Print the difference when a failing assertion compares objects such as `ArrayBuffer`, `DataView` or generators, instead of throwing a `TypeError` ([#16551](https://github.com/jestjs/jest/pull/16551))
- Avoid slow regular expressions when parsing or formatting long text ([#16654](https://github.com/jestjs/jest/pull/16654))
- Print the `name`, `size` and `type` of `Blob` and `File` objects in failure messages, instead of `{}` in jsdom ([#16700](https://github.com/jestjs/jest/pull/16700))
- Update `@types/node` to v22 and use `@tsconfig/node22` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Updated dependencies [[`e91be66`](https://github.com/jestjs/jest/commit/e91be6606eaaa1218d23e5cec2be55b4344deab2), [`f4b5778`](https://github.com/jestjs/jest/commit/f4b577836193019b977e1e32b1a89a1ec8915f18), [`b29b21c`](https://github.com/jestjs/jest/commit/b29b21c7bf6b3aaec1b23734e63722756a5447f8), [`a6e8d81`](https://github.com/jestjs/jest/commit/a6e8d8170502aa31fc319af86147d5092e6faba5), [`1bf9199`](https://github.com/jestjs/jest/commit/1bf9199d72b69213fb0420cf589ff5e2339b1bf9), [`5c746ca`](https://github.com/jestjs/jest/commit/5c746ca6e113b55fa12ded89313328f93fa91713), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`4b85fca`](https://github.com/jestjs/jest/commit/4b85fca625bcb71a9b21d43972c3a99a0c717eee), [`5c746ca`](https://github.com/jestjs/jest/commit/5c746ca6e113b55fa12ded89313328f93fa91713), [`0f40113`](https://github.com/jestjs/jest/commit/0f40113c3fcc41b41bb4ad9fd7ee8157d3fa2fbb), [`0f40113`](https://github.com/jestjs/jest/commit/0f40113c3fcc41b41bb4ad9fd7ee8157d3fa2fbb), [`e0c48c2`](https://github.com/jestjs/jest/commit/e0c48c21d776e0fa9b6c1d1cad945673463ec376), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7)]:
  - pretty-format@31.0.0-next.0
  - jest-diff@31.0.0-next.0
  - @jest/get-type@31.0.0-next.0
