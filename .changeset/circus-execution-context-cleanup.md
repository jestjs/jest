---
jest-circus: patch
---

Stop creating an async context for each `beforeEach` and `afterEach` call, which lowers the memory a test file with those hooks uses while it runs
