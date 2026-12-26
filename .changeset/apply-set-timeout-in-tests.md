---
jest-circus: patch
jest-runtime: patch
---

Apply `jest.setTimeout()` when it is called inside a test or hook, both to that test or hook and to the ones that run after it, like `jest-jasmine2` does
