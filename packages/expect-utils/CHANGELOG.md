# @jest/expect-utils

## 31.0.0-next.0

### Major Changes

- Compare regular expressions by source and flags in `subsetEquality`, so `expect({a: /foo/}).toMatchObject({a: /bar/})` no longer passes ([#16563](https://github.com/jestjs/jest/pull/16563))
- Compare `Blob` objects by size and type, and `File` objects also by name, so that different files are no longer equal in the jsdom environment ([#16670](https://github.com/jestjs/jest/pull/16670))
- Drop support for Node.js versions 18, 20 and 25. The supported range is `^22.22.2 || ^24.15.0 || >=26.0.0` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Drop support for `typescript@5.4`, `5.5` and `5.6`, minimum version is now `5.7` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Compare `URL`, `Blob` and `File` objects by their properties in `toMatchObject` and in snapshot property matchers, so that different URLs and files no longer match ([#16701](https://github.com/jestjs/jest/pull/16701))

### Minor Changes

- Support using [`Error.isError`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Error/isError) to handle cross-realm error objects ([#16608](https://github.com/jestjs/jest/pull/16608))

### Patch Changes

- Fix `spyOn` typings for overloaded methods so `mockReturnValue`, `mockResolvedValue`, and `mockRejectedValue` (and their `*Once` variants) accept any overload's return or resolved value instead of collapsing to the last overload ([#16191](https://github.com/jestjs/jest/pull/16191))
- Compare boxed `BigInt` and `Symbol` objects by the value they wrap, so `expect(Object(1n)).toEqual(Object(2n))` no longer passes ([#16622](https://github.com/jestjs/jest/pull/16622))
- Report a normal mismatch in `toMatchObject` when a nested value is `null` or `undefined` and the expected object contains a circular reference ([#16789](https://github.com/jestjs/jest/pull/16789))
- Print the diff instead of throwing a `RangeError` when `toMatchObject` fails on objects with circular references inside arrays ([#16702](https://github.com/jestjs/jest/pull/16702))
- Update `@types/node` to v22 and use `@tsconfig/node22` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Updated dependencies [[`c2275e1`](https://github.com/jestjs/jest/commit/c2275e1b93856044c29e654108040e4f5437257b), [`1bf9199`](https://github.com/jestjs/jest/commit/1bf9199d72b69213fb0420cf589ff5e2339b1bf9), [`411d7b6`](https://github.com/jestjs/jest/commit/411d7b65c4da5434d7190c193c5534b208b65e2b), [`74e6593`](https://github.com/jestjs/jest/commit/74e6593d26f4d81e69f7e65afec1f4b4abad1bc2), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`86198a0`](https://github.com/jestjs/jest/commit/86198a0f4d02efef2a9e4d941cd73b53a9878f53), [`4bc7fa5`](https://github.com/jestjs/jest/commit/4bc7fa54635c5a3e67529460ec6946d041d4a329), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`c2275e1`](https://github.com/jestjs/jest/commit/c2275e1b93856044c29e654108040e4f5437257b), [`e0c48c2`](https://github.com/jestjs/jest/commit/e0c48c21d776e0fa9b6c1d1cad945673463ec376), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7)]:
  - jest-util@31.0.0-next.0
  - @jest/get-type@31.0.0-next.0
