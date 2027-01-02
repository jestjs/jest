---
jest-circus: patch
jest-runtime: patch
_:
  pr: 16603
---

Reference-count active test scopes in `TestState` so overlapping `test.concurrent` tests and hooks no longer throw `outside of the scope of the test code` on lazy `require()`, dynamic `import()`, or fake timer APIs, and skip entering test code on `test_fn_start` when a `before*` hook has already failed
