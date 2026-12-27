---
jest-circus: patch
jest-jasmine2: patch
jest-snapshot: minor
_:
  pr: 16402
---

Support ES modules in `snapshotResolver`. Jest now loads the resolver outside the test sandbox, so `jest.mock()` and `moduleNameMapper` no longer apply to its imports.
