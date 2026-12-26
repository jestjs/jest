---
jest-circus: patch
_:
  pr: 16553
---

Disable each test file's `AsyncLocalStorage` when the file finishes, so a worker on Node versions before 24 no longer gets slower with every test file it runs
