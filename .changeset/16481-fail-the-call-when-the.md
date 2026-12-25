---
jest-worker: patch
_:
  pr: 16481
---

Fail the call when the child process cannot send its result, instead of crashing the child or leaving the call pending
