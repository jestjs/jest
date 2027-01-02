---
'@jest/core': patch
_:
  pr: 16562
---

Run the tests again in watch mode when a file changes while a run is in progress, at most twice in a row, and keep watching after a run throws, e.g. in `globalSetup`
