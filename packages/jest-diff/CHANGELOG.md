# jest-diff

## 31.0.0-next.0

### Major Changes

- Drop support for Node.js versions 18, 20 and 25. The supported range is `^22.22.2 || ^24.15.0 || >=26.0.0` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Drop support for `typescript@5.4`, `5.5` and `5.6`, minimum version is now `5.7` ([#16628](https://github.com/jestjs/jest/pull/16628))

### Minor Changes

- Add an `isCommonLine` option to `diffLinesUnified2` and `diff`, to print lines that compare as equal as changed ([#17001](https://github.com/jestjs/jest/pull/17001))

### Patch Changes

- Print the diff for a `Set` or `Map` that contains a symbol, instead of failing the assertion with `TypeError: Cannot convert a Symbol value to a string` ([#16418](https://github.com/jestjs/jest/pull/16418))
- Speed up diffs. Objects are formatted once instead of twice, so a diff of two arrays of 100 objects takes 1.5 ms instead of 2.4 ms. The time is no longer quadratic if the lines that both values have are in the same order, so a diff of two arrays of 200 objects that all changed takes 3.5 ms instead of 15.6 ms, and a diff of two arrays of 2,000 different numbers takes 1.8 ms instead of 33 ms. A diff of two texts of 20,000 characters with 1% changed takes 2.1 ms instead of 2.9 ms ([#16818](https://github.com/jestjs/jest/pull/16818))
- Keep using the original `Object`, `Array` and `ArrayBuffer` when a test replaces them, which also makes equality checks and value formatting faster inside test files ([#16770](https://github.com/jestjs/jest/pull/16770))
- Avoid slow regular expressions when parsing or formatting long text ([#16654](https://github.com/jestjs/jest/pull/16654))
- Print the `name`, `size` and `type` of `Blob` and `File` objects in failure messages, instead of `{}` in jsdom, and report a mock that only inherits the prototype as a mismatch instead of throwing a `TypeError` in Node ([#16700](https://github.com/jestjs/jest/pull/16700))
- Update `@types/node` to v22 and use `@tsconfig/node22` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Updated dependencies [[`e91be66`](https://github.com/jestjs/jest/commit/e91be6606eaaa1218d23e5cec2be55b4344deab2), [`b29b21c`](https://github.com/jestjs/jest/commit/b29b21c7bf6b3aaec1b23734e63722756a5447f8), [`a6e8d81`](https://github.com/jestjs/jest/commit/a6e8d8170502aa31fc319af86147d5092e6faba5), [`1bf9199`](https://github.com/jestjs/jest/commit/1bf9199d72b69213fb0420cf589ff5e2339b1bf9), [`5c746ca`](https://github.com/jestjs/jest/commit/5c746ca6e113b55fa12ded89313328f93fa91713), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`eaa45d4`](https://github.com/jestjs/jest/commit/eaa45d4b2fda5f1cbe6b04e0b2936b70bed4543a), [`54d5f2d`](https://github.com/jestjs/jest/commit/54d5f2d4f14dd7a149b074c219e322c3204140d0), [`4b85fca`](https://github.com/jestjs/jest/commit/4b85fca625bcb71a9b21d43972c3a99a0c717eee), [`f2e3f44`](https://github.com/jestjs/jest/commit/f2e3f44c1ee6a2650f350cc61914303ccbadce7d), [`793b00f`](https://github.com/jestjs/jest/commit/793b00f42dfbb216220affdf375bf35176b1dd26), [`359f1f2`](https://github.com/jestjs/jest/commit/359f1f20defa968b454f17cae9c973c298352207), [`0f40113`](https://github.com/jestjs/jest/commit/0f40113c3fcc41b41bb4ad9fd7ee8157d3fa2fbb), [`f654c81`](https://github.com/jestjs/jest/commit/f654c81f70cc936682c49f5887600f33599c8344), [`4df6949`](https://github.com/jestjs/jest/commit/4df694937c00a7190745d35a4cca067b8770e9ca), [`0f40113`](https://github.com/jestjs/jest/commit/0f40113c3fcc41b41bb4ad9fd7ee8157d3fa2fbb), [`e0c48c2`](https://github.com/jestjs/jest/commit/e0c48c21d776e0fa9b6c1d1cad945673463ec376), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7)]:
  - pretty-format@31.0.0-next.0
  - @jest/diff-sequences@31.0.0-next.0
  - @jest/get-type@31.0.0-next.0
