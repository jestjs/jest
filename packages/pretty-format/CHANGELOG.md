# pretty-format

## 31.0.0-next.0

### Major Changes

- Print `Number`, `String`, `Boolean`, `BigInt` and `Symbol` wrapper objects with the primitive they wrap, so a failing assertion shows `[Number: 1]` instead of `Number {}` ([#16409](https://github.com/jestjs/jest/pull/16409))
- Print the bytes of `ArrayBuffer` and `DataView` values created in another realm, and print detached ones as empty instead of throwing ([#16589](https://github.com/jestjs/jest/pull/16589))
- Drop support for Node.js versions 18, 20 and 25. The supported range is `^22.22.2 || ^24.15.0 || >=26.0.0` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Drop support for `typescript@5.4`, `5.5` and `5.6`, minimum version is now `5.7` ([#16628](https://github.com/jestjs/jest/pull/16628))

### Minor Changes

- Add a `BlobAndFile` plugin, which prints the `size` and `type` of `Blob` objects, and also the `name` of `File` objects ([#16700](https://github.com/jestjs/jest/pull/16700))

### Patch Changes

- Stop the `DOMElement` plugin from throwing and catching a `TypeError` for every `null` or `undefined` value it tests, which made printing objects with many `null` fields slow ([#16531](https://github.com/jestjs/jest/pull/16531))
- Avoid slow regular expressions when parsing or formatting long text ([#16654](https://github.com/jestjs/jest/pull/16654))
- Look up the global `window` once per `format` call instead of once per printed object ([#16765](https://github.com/jestjs/jest/pull/16765))
- Skip escaping strings that contain no quotes or backslashes ([#16765](https://github.com/jestjs/jest/pull/16765))
- Update `@types/node` to v22 and use `@tsconfig/node22` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Updated dependencies [[`1bf9199`](https://github.com/jestjs/jest/commit/1bf9199d72b69213fb0420cf589ff5e2339b1bf9), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7)]:
  - @jest/schemas@31.0.0-next.0
