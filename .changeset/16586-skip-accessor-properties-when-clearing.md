---
jest-mock: patch
_:
  pr: 16586
---

Skip accessor properties when clearing mocks on the global at teardown, so a test file that never reads a lazy global whose getter calls `require()` no longer fails
