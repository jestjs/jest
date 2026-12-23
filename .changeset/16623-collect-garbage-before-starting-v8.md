---
jest-runtime: patch
_:
  pr: 16623
---

Collect garbage before starting V8 precise coverage for subsequent test files in a worker, preventing finished test files' compiled code from being retained
