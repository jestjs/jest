# @jest/expect-utils

## 31.0.0-next.0

### Major Changes

- Compare regular expressions by source and flags in `subsetEquality`, so `expect({a: /foo/}).toMatchObject({a: /bar/})` no longer passes ([#16563](https://github.com/jestjs/jest/pull/16563))
- Compare an `ArrayBuffer`, a `SharedArrayBuffer` and a `DataView` by their bytes, and leave binary data to that comparison in `subsetEquality`, so `expect(bufferA).toEqual(bufferB)` and `toMatchObject` no longer pass for different bytes. Properties added to a buffer or a view are compared as before, a detached buffer is compared without reading its bytes, and binary data that matches is not reported as a difference. A value that only carries a binary tag, and a view that no longer fits its buffer, are compared by their keys instead. ([#16731](https://github.com/jestjs/jest/pull/16731))
- Compare `Blob` objects by size and type, and `File` objects also by name, so that different files are no longer equal in the jsdom environment, and a file no longer equals a mock that only inherits its prototype ([#16670](https://github.com/jestjs/jest/pull/16670))
- Drop support for Node.js versions 18, 20 and 25. The supported range is `^22.22.2 || ^24.15.0 || >=26.0.0` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Drop support for `typescript@5.4`, `5.5` and `5.6`, minimum version is now `5.7` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Compare `URL`, `Blob` and `File` objects by their properties in `toMatchObject` and in snapshot property matchers, so that different URLs and files no longer match ([#16701](https://github.com/jestjs/jest/pull/16701))

### Minor Changes

- Support using [`Error.isError`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Error/isError) to handle cross-realm error objects ([#16608](https://github.com/jestjs/jest/pull/16608))

### Patch Changes

- Fix `spyOn` typings for overloaded methods so `mockReturnValue`, `mockResolvedValue`, and `mockRejectedValue` (and their `*Once` variants) accept any overload's return or resolved value instead of collapsing to the last overload ([#16191](https://github.com/jestjs/jest/pull/16191))
- Compare boxed `BigInt` and `Symbol` objects by the value they wrap, so `expect(Object(1n)).toEqual(Object(2n))` no longer passes ([#16622](https://github.com/jestjs/jest/pull/16622))
- Ignore the insertion order of named array properties in `toStrictEqual` while still comparing their values and the positions of array holes. ([#17031](https://github.com/jestjs/jest/pull/17031))
- Compare large nested objects faster in `toEqual`, `toStrictEqual` and `toMatchObject` ([#16798](https://github.com/jestjs/jest/pull/16798))
- Keep using the original `Object`, `Array` and `ArrayBuffer` when a test replaces them, which also makes equality checks and value formatting faster inside test files ([#16770](https://github.com/jestjs/jest/pull/16770))
- Treat an iterator as equal to itself in all matchers, without consuming it ([#16822](https://github.com/jestjs/jest/pull/16822))
- Match a circular reference in `toMatchObject` when it leads back to the two objects that are already being compared. This accepts some circular objects that were wrongly rejected, such as ones with extra properties, and compares objects that link to each other much faster. A `.not.toMatchObject` assertion that relied on the wrong result can now fail ([#16998](https://github.com/jestjs/jest/pull/16998))
- Ignore extra non-index properties of arrays in `toMatchObject` and in snapshot property matchers, so that `expect({a: 'ab'.match(/a/)}).toMatchObject({a: ['a']})` passes. A `.not.toMatchObject` assertion that passed only because of such a property now fails ([#16907](https://github.com/jestjs/jest/pull/16907))
- Fix a stack overflow when comparing nested circular iterables, such as a Set containing a Map that references itself ([#16954](https://github.com/jestjs/jest/pull/16954))
- Report a normal mismatch in `toMatchObject` when a nested value is `null` or `undefined` and the expected object contains a circular reference ([#16789](https://github.com/jestjs/jest/pull/16789))
- Print the diff instead of throwing a `RangeError` when `toMatchObject` fails on objects with circular references inside arrays ([#16702](https://github.com/jestjs/jest/pull/16702))
- Show the non-index properties of arrays when they are the only difference in a failed `toBe`, `toEqual`, `toStrictEqual`, `toMatchObject` or `toHaveProperty` assertion, instead of printing the same text for both values ([#16907](https://github.com/jestjs/jest/pull/16907))
- Update `@types/node` to v22 and use `@tsconfig/node22` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Updated dependencies [[`c2275e1`](https://github.com/jestjs/jest/commit/c2275e1b93856044c29e654108040e4f5437257b), [`1bf9199`](https://github.com/jestjs/jest/commit/1bf9199d72b69213fb0420cf589ff5e2339b1bf9), [`2727462`](https://github.com/jestjs/jest/commit/2727462cbda3659e8aacd26308ebc452a232f54c), [`411d7b6`](https://github.com/jestjs/jest/commit/411d7b65c4da5434d7190c193c5534b208b65e2b), [`d485ea8`](https://github.com/jestjs/jest/commit/d485ea87830722fcdf0cc059cab4bde1201a20ca), [`74e6593`](https://github.com/jestjs/jest/commit/74e6593d26f4d81e69f7e65afec1f4b4abad1bc2), [`bc4b97e`](https://github.com/jestjs/jest/commit/bc4b97ed5ded26dcb78a09407780fef30502604e), [`6ec16f7`](https://github.com/jestjs/jest/commit/6ec16f7e16e5f71f6152e8aed45a038c78de43b3), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`54d5f2d`](https://github.com/jestjs/jest/commit/54d5f2d4f14dd7a149b074c219e322c3204140d0), [`86198a0`](https://github.com/jestjs/jest/commit/86198a0f4d02efef2a9e4d941cd73b53a9878f53), [`4bc7fa5`](https://github.com/jestjs/jest/commit/4bc7fa54635c5a3e67529460ec6946d041d4a329), [`08e3f5e`](https://github.com/jestjs/jest/commit/08e3f5e7925e32fff121921ea715a51dd26083fd), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`c2275e1`](https://github.com/jestjs/jest/commit/c2275e1b93856044c29e654108040e4f5437257b), [`d485ea8`](https://github.com/jestjs/jest/commit/d485ea87830722fcdf0cc059cab4bde1201a20ca), [`e0c48c2`](https://github.com/jestjs/jest/commit/e0c48c21d776e0fa9b6c1d1cad945673463ec376), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7)]:
  - jest-util@31.0.0-next.0
  - @jest/get-type@31.0.0-next.0
