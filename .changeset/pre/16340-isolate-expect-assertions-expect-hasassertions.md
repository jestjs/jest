---
expect: patch
jest-circus: major
_:
  pr: 16340
---

Isolate `expect.assertions` / `expect.hasAssertions` state per concurrent test so `test.concurrent` no longer shares assertion counts
