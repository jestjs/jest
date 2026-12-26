---
jest-circus: major
jest-runtime: patch
---

Apply `jest.setTimeout()` when it is called inside a test or hook. In a test, `beforeEach` or `afterEach` it applies to that test only, in `beforeAll` and `afterAll` to the rest of the file
