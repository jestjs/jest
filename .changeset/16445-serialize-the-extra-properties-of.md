---
jest-worker: patch
_:
  pr: 16445
---

Serialize the extra properties of worker errors, so a worker throwing an error carrying a function no longer crashes the run with an uncaught `DataCloneError`
