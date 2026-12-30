---
jest-resolve-dependencies: patch
---

Look up manual mocks for `--findRelatedTests`, `--onlyChanged` and `--watch` like `jest.mock()` does. A change to the mock of an installed package now also runs the tests that depend on that package, and mocks of modules that are imported with a file extension or through a directory, or that share a file name with another mock, are no longer missed
