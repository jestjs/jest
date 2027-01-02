# jest-matcher-utils

## 31.0.0-next.0

### Major Changes

- Keep `export {};` in bundled type definitions, so internal declarations such as `TestScheduler` from `@jest/core` are no longer exposed as exports ([#16604](https://github.com/jestjs/jest/pull/16604))
- Drop support for Node.js versions 18, 20 and 25. The supported range is `^22.22.2 || ^24.15.0 || >=26.0.0` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Drop support for `typescript@5.4`, `5.5` and `5.6`, minimum version is now `5.7` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Remove the `expectedCycles` and `receivedCycles` parameters of `replaceMatchedToAsymmetricMatcher`, which had no effect on the result ([#16908](https://github.com/jestjs/jest/pull/16908))

### Patch Changes

- Print a diff instead of throwing when an asymmetric matcher reads private fields of the received object ([#16512](https://github.com/jestjs/jest/pull/16512))
- Print the difference when a failing assertion compares objects such as `ArrayBuffer`, `DataView` or generators, instead of throwing a `TypeError` ([#16551](https://github.com/jestjs/jest/pull/16551))
- Copy plain objects faster before a diff, and track the visited objects in a `Set`. The time is no longer quadratic, so the message of a failed `toEqual` for two arrays of 200 nested objects takes 3.7 ms instead of 5.5 ms, and for 16,000 objects 60 ms instead of 144 ms ([#16855](https://github.com/jestjs/jest/pull/16855))
- Keep using the original `Object`, `Array` and `ArrayBuffer` when a test replaces them, which also makes equality checks and value formatting faster inside test files ([#16770](https://github.com/jestjs/jest/pull/16770))
- Avoid slow regular expressions when parsing or formatting long text ([#16654](https://github.com/jestjs/jest/pull/16654))
- Print the `name`, `size` and `type` of `Blob` and `File` objects in failure messages, instead of `{}` in jsdom, and report a mock that only inherits the prototype as a mismatch instead of throwing a `TypeError` in Node ([#16700](https://github.com/jestjs/jest/pull/16700))
- Show the non-index properties of arrays when they are the only difference in a failed `toBe`, `toEqual`, `toStrictEqual`, `toMatchObject` or `toHaveProperty` assertion, instead of printing the same text for both values ([#16907](https://github.com/jestjs/jest/pull/16907))
- Update `@types/node` to v22 and use `@tsconfig/node22` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Updated dependencies [[`e91be66`](https://github.com/jestjs/jest/commit/e91be6606eaaa1218d23e5cec2be55b4344deab2), [`f4b5778`](https://github.com/jestjs/jest/commit/f4b577836193019b977e1e32b1a89a1ec8915f18), [`b29b21c`](https://github.com/jestjs/jest/commit/b29b21c7bf6b3aaec1b23734e63722756a5447f8), [`a6e8d81`](https://github.com/jestjs/jest/commit/a6e8d8170502aa31fc319af86147d5092e6faba5), [`1bf9199`](https://github.com/jestjs/jest/commit/1bf9199d72b69213fb0420cf589ff5e2339b1bf9), [`5c746ca`](https://github.com/jestjs/jest/commit/5c746ca6e113b55fa12ded89313328f93fa91713), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`17e7f03`](https://github.com/jestjs/jest/commit/17e7f030fc2fc210d55bf787bbddb1f2ecfed932), [`066cc20`](https://github.com/jestjs/jest/commit/066cc204fa998a01ad1cd4604abb3415625b4441), [`54d5f2d`](https://github.com/jestjs/jest/commit/54d5f2d4f14dd7a149b074c219e322c3204140d0), [`6162119`](https://github.com/jestjs/jest/commit/6162119c4de0ec8a54c9ebe4a2dadf0c5bff0204), [`4b85fca`](https://github.com/jestjs/jest/commit/4b85fca625bcb71a9b21d43972c3a99a0c717eee), [`f2e3f44`](https://github.com/jestjs/jest/commit/f2e3f44c1ee6a2650f350cc61914303ccbadce7d), [`793b00f`](https://github.com/jestjs/jest/commit/793b00f42dfbb216220affdf375bf35176b1dd26), [`5c746ca`](https://github.com/jestjs/jest/commit/5c746ca6e113b55fa12ded89313328f93fa91713), [`359f1f2`](https://github.com/jestjs/jest/commit/359f1f20defa968b454f17cae9c973c298352207), [`0f40113`](https://github.com/jestjs/jest/commit/0f40113c3fcc41b41bb4ad9fd7ee8157d3fa2fbb), [`f654c81`](https://github.com/jestjs/jest/commit/f654c81f70cc936682c49f5887600f33599c8344), [`4df6949`](https://github.com/jestjs/jest/commit/4df694937c00a7190745d35a4cca067b8770e9ca), [`0f40113`](https://github.com/jestjs/jest/commit/0f40113c3fcc41b41bb4ad9fd7ee8157d3fa2fbb), [`e0c48c2`](https://github.com/jestjs/jest/commit/e0c48c21d776e0fa9b6c1d1cad945673463ec376), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7)]:
  - pretty-format@31.0.0-next.0
  - jest-diff@31.0.0-next.0
  - @jest/get-type@31.0.0-next.0
