---
jest-circus: patch
jest-jasmine2: patch
jest-runtime: minor
jest-snapshot: minor
_:
  pr: 16402
---

Support ESM `snapshotResolver` and `snapshotSerializers` configuration modules by loading them outside the test sandbox. Their transitive imports no longer use `jest.mock()` or `moduleNameMapper`
