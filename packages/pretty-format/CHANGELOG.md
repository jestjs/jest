# pretty-format

## 31.0.0-next.0

### Major Changes

- Print `Number`, `String`, `Boolean`, `BigInt` and `Symbol` wrapper objects with the primitive they wrap, so a failing assertion shows `[Number: 1]` instead of `Number {}` ([#16409](https://github.com/jestjs/jest/pull/16409))
- Print the bytes of `ArrayBuffer` and `DataView` values created in another realm, and print detached ones as empty instead of throwing ([#16589](https://github.com/jestjs/jest/pull/16589))
- Drop support for Node.js versions 18, 20 and 25. The supported range is `^22.22.2 || ^24.15.0 || >=26.0.0` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Drop support for `typescript@5.4`, `5.5` and `5.6`, minimum version is now `5.7` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Print `BigInt64Array`, `BigUint64Array`, `Float16Array` and `SharedArrayBuffer` as lists of their items, like the other typed arrays and `ArrayBuffer`, instead of as objects with index keys (or, with `min`, without their type name) ([#16771](https://github.com/jestjs/jest/pull/16771))
- Print the entries of web API classes that hold key-value pairs, such as `FormData`, `Headers` and `URLSearchParams`, which used to print as empty ([#16894](https://github.com/jestjs/jest/pull/16894))

### Minor Changes

- Add a `BlobAndFile` plugin, which prints the `size` and `type` of `Blob` objects, and also the `name` of `File` objects. It skips mocks that only inherit the prototype ([#16700](https://github.com/jestjs/jest/pull/16700))

### Patch Changes

- Stop the `DOMElement` plugin from throwing and catching a `TypeError` for every `null` or `undefined` value it tests, which made printing objects with many `null` fields slow ([#16531](https://github.com/jestjs/jest/pull/16531))
- Keep using the original `Object`, `Array` and `ArrayBuffer` when a test replaces them, which also makes equality checks and value formatting faster inside test files ([#16770](https://github.com/jestjs/jest/pull/16770))
- Avoid slow regular expressions when parsing or formatting long text ([#16654](https://github.com/jestjs/jest/pull/16654))
- Load faster in every test file: import the used functions of `graceful-fs` and `path` by name, which avoids a copy of the whole module, and load `ansi-styles` in `pretty-format` only when `highlight` is on. A test that mocks `fs.existsSync` no longer affects how `jest-snapshot` matches a stored snapshot ([#17017](https://github.com/jestjs/jest/pull/17017))
- Look up the global `window` once per `format` call instead of once per printed object ([#16765](https://github.com/jestjs/jest/pull/16765))
- Skip the built-in plugins when printing primitives, property names, and plain objects and arrays, which they never match. Printing a large GeoJSON object with all built-in plugins takes 4.4 ms instead of 13.7 ms, and printing 3,000 small objects without a prototype takes 1.7 ms instead of 4.5 ms ([#16819](https://github.com/jestjs/jest/pull/16819))
- Skip escaping strings that contain no quotes or backslashes ([#16765](https://github.com/jestjs/jest/pull/16765))
- Update `@types/node` to v22 and use `@tsconfig/node22` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Updated dependencies [[`1bf9199`](https://github.com/jestjs/jest/commit/1bf9199d72b69213fb0420cf589ff5e2339b1bf9), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`0788dc5`](https://github.com/jestjs/jest/commit/0788dc5b698ec632504a0a277eb7cf218f6e92ee), [`b79c1c7`](https://github.com/jestjs/jest/commit/b79c1c7561b841e49a24ef13278f62cc931d7148), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7)]:
  - @jest/schemas@31.0.0-next.0
