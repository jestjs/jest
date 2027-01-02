---
jest-runtime: patch
_:
  pr: 16477
---

Stop re-reading every required module's source from disk in each test file before asking the transformer, which already holds the result for the worker
