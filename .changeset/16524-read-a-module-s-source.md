---
jest-runtime: patch
_:
  pr: 16524
---

Read a module's source only when its transform isn't already cached in the worker, instead of re-reading every module in every test file
